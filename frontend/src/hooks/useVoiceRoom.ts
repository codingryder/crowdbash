import { useCallback, useEffect, useRef, useState } from 'react';
import type { Room as LiveRoom, Participant } from 'livekit-client';
import api from '../lib/api';
import { MAX_DELAY, VoiceSink } from '../lib/voiceSink';

export type Role = 'host' | 'speaker' | 'listener';

export interface Person {
  identity: string;
  name: string;
  role: Role;
  speaking: boolean;
  micOn: boolean;
  /** When they raised their hand (epoch seconds), or null. */
  hand: number | null;
  isMe: boolean;
}

interface Preview { listeners: number; stage: { name: string; role: Role }[] }

/** What the listener should do about their stream, after matching clocks. */
export type SyncResult =
  | { kind: 'delayed'; seconds: number }
  | { kind: 'ahead'; seconds: number }
  | { kind: 'mismatch' }
  | { kind: 'matched' };

export function errorText(e: unknown, fallback: string): string {
  const detail = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
}

function toPerson(p: Participant): Person {
  const hand = Number(p.attributes.hand);
  return {
    identity: p.identity,
    name: p.name || 'Guest',
    role: (p.attributes.role as Role) || 'listener',
    speaking: p.isSpeaking,
    micOn: p.isMicrophoneEnabled,
    hand: hand > 0 ? hand : null,
    isMe: p.isLocal,
  };
}

export function useVoiceRoom(roomId: string | undefined) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [preview, setPreview] = useState<Preview>({ listeners: 0, stage: [] });
  const [state, setState] = useState<'idle' | 'joining' | 'joined' | 'reconnecting'>('idle');
  const [people, setPeople] = useState<Person[]>([]);
  const [clockZero, setClockZero] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [delay, setDelayState] = useState(0);
  const roomRef = useRef<LiveRoom | null>(null);
  const sinkRef = useRef<VoiceSink | null>(null);
  /** Server clock minus this device's clock, in seconds. */
  const offsetRef = useRef(0);

  const me = people.find((p) => p.isMe) || null;
  const onStage = me?.role === 'host' || me?.role === 'speaker';
  // Speakers must hear each other live to hold a conversation.
  const activeDelay = onStage ? 0 : delay;

  const serverNow = useCallback(() => Date.now() / 1000 + offsetRef.current, []);

  // ── Before joining: is voice on, and who's in there? ──
  useEffect(() => {
    if (!roomId || state !== 'idle') return;
    let stop = false;
    async function load() {
      const sent = Date.now();
      try {
        const { data } = await api.get(`/api/voice/${roomId}/status`);
        if (stop) return;
        offsetRef.current = data.server_now - (sent + Date.now()) / 2000;
        setEnabled(data.enabled);
        setPreview({ listeners: data.listeners, stage: data.stage });
      } catch {
        if (!stop) setEnabled((v) => v ?? false);
      }
    }
    load();
    const t = setInterval(load, 15000);
    return () => { stop = true; clearInterval(t); };
  }, [roomId, state]);

  // ── Delay: remembered per room so a refresh doesn't spoil anything ──
  useEffect(() => {
    try { setDelayState(Number(sessionStorage.getItem(`cb:delay:${roomId}`)) || 0); } catch { setDelayState(0); }
  }, [roomId]);

  const setDelay = useCallback((seconds: number) => {
    const next = Math.round(Math.min(Math.max(seconds, 0), MAX_DELAY));
    setDelayState(next);
    try { sessionStorage.setItem(`cb:delay:${roomId}`, String(next)); } catch { /* private mode */ }
  }, [roomId]);

  useEffect(() => { sinkRef.current?.setDelay(activeDelay); }, [activeDelay, state]);

  const cleanUp = useCallback(() => {
    sinkRef.current?.close();
    sinkRef.current = null;
    roomRef.current = null;
    setPeople([]);
    setClockZero(null);
    setState('idle');
  }, []);

  const leave = useCallback(async () => {
    await roomRef.current?.disconnect();
  }, []);

  useEffect(() => () => { void roomRef.current?.disconnect(); }, [roomId]);

  /** Call from a tap handler: browsers only allow sound after one. */
  const join = useCallback(async () => {
    if (!roomId || roomRef.current || sinkRef.current) return;
    setNotice(null);
    setState('joining');
    const sink = new VoiceSink();
    sinkRef.current = sink;
    try {
      const [{ Room, RoomEvent, DisconnectReason, Track }, { data }] = await Promise.all([
        import('livekit-client'),
        api.post(`/api/voice/${roomId}/join`),
      ]);
      const room = new Room({
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      roomRef.current = room;

      let queued = false;
      const refresh = () => {
        if (queued) return;
        queued = true;
        setTimeout(() => {
          queued = false;
          if (roomRef.current !== room) return;
          setPeople([room.localParticipant, ...room.remoteParticipants.values()].map(toPerson));
        }, 100);
      };
      const readClock = () => {
        try { setClockZero(JSON.parse(room.metadata || '{}').clock_zero ?? null); } catch { setClockZero(null); }
      };

      room
        .on(RoomEvent.ParticipantConnected, refresh)
        .on(RoomEvent.ParticipantDisconnected, refresh)
        .on(RoomEvent.ActiveSpeakersChanged, refresh)
        .on(RoomEvent.TrackMuted, refresh)
        .on(RoomEvent.TrackUnmuted, refresh)
        .on(RoomEvent.LocalTrackPublished, refresh)
        .on(RoomEvent.LocalTrackUnpublished, refresh)
        .on(RoomEvent.TrackSubscribed, (track) => {
          if (track.kind === Track.Kind.Audio) sink.add(track);
          refresh();
        })
        .on(RoomEvent.TrackUnsubscribed, (track) => { sink.remove(track); refresh(); })
        .on(RoomEvent.ParticipantAttributesChanged, (changed, p) => {
          if (p.isLocal && changed.role === 'speaker') setNotice("You're on stage. Tap the mic when you want to talk.");
          if (p.isLocal && changed.role === 'listener') {
            setNotice("You're back in the audience.");
            void room.localParticipant.setMicrophoneEnabled(false);
          }
          refresh();
        })
        .on(RoomEvent.RoomMetadataChanged, readClock)
        .on(RoomEvent.Reconnecting, () => setState('reconnecting'))
        .on(RoomEvent.Reconnected, () => { setState('joined'); refresh(); })
        .on(RoomEvent.Disconnected, (reason) => {
          if (reason === DisconnectReason.PARTICIPANT_REMOVED) setNotice('A host removed you from this room.');
          else if (reason === DisconnectReason.DUPLICATE_IDENTITY) setNotice("You've joined from another tab or device.");
          else if (reason !== DisconnectReason.CLIENT_INITIATED) setNotice('The audio dropped. Tap to listen again.');
          if (roomRef.current === room) cleanUp();
        });

      await room.connect(data.url, data.token);
      if (roomRef.current !== room) return; // left while connecting
      setState('joined');
      readClock();
      refresh();
    } catch (e) {
      void roomRef.current?.disconnect();
      cleanUp();
      setNotice(errorText(e, "Couldn't join the audio. Check your connection and try again."));
    }
  }, [roomId, cleanUp]);

  // ── Actions ──
  const act = useCallback(async (path: string, body?: unknown) => {
    try {
      await api.post(`/api/voice/${roomId}/${path}`, body);
      return true;
    } catch (e) {
      setNotice(errorText(e, "That didn't work. Try again."));
      return false;
    }
  }, [roomId]);

  const toggleMic = useCallback(async () => {
    const lp = roomRef.current?.localParticipant;
    if (!lp) return;
    const turningOn = !lp.isMicrophoneEnabled;
    // The Permissions API, where it's available, catches a denied mic before
    // LiveKit does — which otherwise flips isMicrophoneEnabled to true even
    // though no track actually publishes, leaving the UI saying "Mic is on".
    if (turningOn && 'permissions' in navigator) {
      try {
        const p = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (p.state === 'denied') {
          setNotice('Microphone is blocked. Click the lock icon next to the URL and allow the microphone, then reload.');
          return;
        }
      } catch { /* permissions API missing this query on Firefox/Safari — fall through */ }
    }
    try {
      await lp.setMicrophoneEnabled(turningOn);
      // Guard against a silent failure: if we asked to turn on but no audio
      // track ended up published, the OS-level permission most likely dropped.
      if (turningOn && !lp.getTrackPublications().some((t: { kind: string; track?: unknown }) => t.kind === 'audio' && t.track)) {
        await lp.setMicrophoneEnabled(false);
        setNotice('Microphone is blocked. Check your browser and system mic permissions, then try again.');
      }
    } catch {
      setNotice('Allow microphone access in your browser to talk.');
    }
  }, []);

  /** The host's match clock right now, in seconds. */
  const hostClock = useCallback(
    () => (clockZero === null ? null : serverNow() - clockZero),
    [clockZero, serverNow],
  );

  const matchClock = useCallback((mySeconds: number): SyncResult => {
    const host = hostClock();
    if (host === null) return { kind: 'mismatch' };
    const behind = Math.round(host - mySeconds);
    // A big gap means different halves or a typo, not a slow stream.
    if (Math.abs(behind) > MAX_DELAY) return { kind: 'mismatch' };
    setDelay(behind);
    if (behind > 1) return { kind: 'delayed', seconds: behind };
    if (behind < -1) return { kind: 'ahead', seconds: -behind };
    return { kind: 'matched' };
  }, [hostClock, setDelay]);

  return {
    enabled, preview, state, people, me, onStage, notice, setNotice,
    delay: activeDelay, setDelay, hasClock: clockZero !== null, hostClock, matchClock, serverNow,
    join, leave, toggleMic,
    raiseHand: (raised: boolean) => act('hand', { raised }),
    setStage: (identity: string, onStageNow: boolean) => act(`stage/${identity}`, { on_stage: onStageNow }),
    mute: (identity: string) => act(`mute/${identity}`),
    remove: (identity: string) => act(`remove/${identity}`),
    setClock: (seconds: number) => act('clock', { seconds }),
  };
}

export type VoiceRoom = ReturnType<typeof useVoiceRoom>;
