import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../lib/api';
import { POST_MATCH_GRACE_MS } from '../lib/features';
import type { Room, ScoreData } from '../types';
import { useAuth } from '../hooks/useAuth';
import { useDelayed, useTick } from '../hooks/useDelayed';
import { useIsMobile } from '../hooks/useIsMobile';
import { useRoom } from '../hooks/useRoom';
import { useSeo } from '../hooks/useSeo';
import { errorText, useVoiceRoom } from '../hooks/useVoiceRoom';
import { useWebSocket } from '../hooks/useWebSocket';
import { useRoomStore } from '../store/roomStore';
import { ChatInput, ChatPanel } from '../components/room/ChatPanel';
import { CompletedMatchView } from '../components/room/CompletedMatchView';
import { ScorecardModal } from '../components/room/ScorecardModal';
import { ShareRoomButton } from '../components/room/ShareRoomButton';
import { Reactions } from '../components/watch/Reactions';
import { ScoreStrip } from '../components/watch/ScoreStrip';
import { VoiceStage } from '../components/watch/VoiceStage';

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col items-center justify-center flex-1" style={{ minHeight: '70vh', gap: 12, color: 'var(--text2)' }}>{children}</div>;
}

/** Human-readable room title: match name for watchalongs, topic for user rooms. */
function roomTitle(room: Room): string {
  if (room.room_type === 'topic') return room.topic || 'Live room';
  return room.match_name;
}

export function WatchRoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { room, loading } = useRoom(roomId);

  const title = room ? roomTitle(room) : undefined;
  const isTopic = room?.room_type === 'topic';
  useSeo({
    title: title ? `${title} live${isTopic ? ' voice room' : ' watchalong'} | Crowdbash` : undefined,
    description: title
      ? isTopic
        ? `Join the live voice room on "${title}". Listen free in your browser.`
        : `Watch ${title} along with other fans, live on voice. Listen free in your browser.`
      : undefined,
    path: roomId ? `/room/${roomId}` : undefined,
  });

  if (loading) return <Centered>Loading room…</Centered>;
  if (!room) return <Centered>We couldn't find that room. <Link to="/" style={{ color: 'var(--green)' }}>See today's matches</Link></Centered>;

  // Stay open for a while after full time: that's when people want to talk.
  // Topic rooms have no "completed" trigger — they only close if the creator ends them.
  const closedFor = room.completed_at ? Date.now() - new Date(room.completed_at).getTime() : Infinity;
  if (room.status === 'closed' && closedFor > POST_MATCH_GRACE_MS && room.room_type !== 'topic') {
    return <div style={{ paddingTop: 60 }}><CompletedMatchView room={room} /></div>;
  }
  return <LiveRoom key={room.id} room={room} />;
}

function LiveRoom({ room }: { room: Room }) {
  const navigate = useNavigate();
  const { sendChat, sendReaction } = useWebSocket(room.id);
  const { user, openAuthModal } = useAuth();
  const voice = useVoiceRoom(room.id);
  const isMobile = useIsMobile(900);
  const [showStats, setShowStats] = useState(false);
  const [closing, setClosing] = useState(false);
  const isTopic = room.room_type === 'topic';
  const title = roomTitle(room);

  const { setScore, setMessages, resetRoom } = useRoomStore.getState();
  const messages = useRoomStore((s) => s.messages);
  const fanCount = useRoomStore((s) => s.fanCount);
  const score = useDelayed(useRoomStore((s) => s.score), voice.delay);
  const isHost = voice.me?.role === 'host';
  const { notice, setNotice } = voice;

  useEffect(() => () => resetRoom(), [resetRoom]);

  // ── Score (match rooms only) ──
  useEffect(() => {
    if (isTopic) return;
    let stop = false;
    async function load() {
      try {
        const { data } = await api.get(`/api/rooms/scorecard/${room.id}`);
        if (!stop && data.scorecard) setScore(data.scorecard as ScoreData);
      } catch { /* next poll will retry */ }
    }
    load();
    const t = setInterval(load, room.status === 'locked' ? 15000 : 60000);
    return () => { stop = true; clearInterval(t); };
  }, [room.id, room.status, setScore, isTopic]);

  // ── Chat history, refetched when a phone wakes up (sockets sleep) ──
  const loadChat = useCallback(async () => {
    try {
      const { data } = await api.get(`/api/rooms/${room.id}/chat`);
      if (!Array.isArray(data)) return;
      const seen = new Set(data.map((m: { id: string }) => m.id));
      setMessages([...data, ...useRoomStore.getState().messages.filter((m) => !seen.has(m.id))]);
    } catch { /* live messages still arrive */ }
  }, [room.id, setMessages]);
  useEffect(() => {
    void loadChat();
    const onVisible = () => { if (document.visibilityState === 'visible') void loadChat(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [loadChat]);

  // Hold back other people's messages by the same delay as the voice.
  useTick(voice.delay > 0);
  const cutoff = voice.delay > 0 ? (voice.serverNow() - voice.delay) * 1000 : Infinity;
  const shownCount = messages.filter((m) => new Date(m.timestamp).getTime() <= cutoff || m.user_id === user?.id).length;
  const visible = useMemo(
    () => messages.filter((m) => new Date(m.timestamp).getTime() <= cutoff || m.user_id === user?.id),
    // cutoff moves every second; only rebuild when it reveals something
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, shownCount, user?.id],
  );

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice, setNotice]);

  async function removePerson(identity: string, name: string) {
    if (!window.confirm(`Remove ${name} from voice and chat for this match?`)) return;
    if (await voice.remove(identity)) setNotice(`${name} was removed.`);
  }

  async function endRoom() {
    if (closing) return;
    const prompt = isTopic
      ? `End "${title}" for everyone? Nobody will be able to join after.`
      : `Close this room for everyone? Nobody will be able to join after.`;
    if (!window.confirm(prompt)) return;
    setClosing(true);
    try {
      await api.post(`/api/rooms/${room.id}/close`);
      navigate('/');
    } catch (e) {
      setNotice(errorText(e, "Couldn't close the room. Try again."));
      setClosing(false);
    }
  }

  async function report(name: string, userId: string, message: string) {
    if (!window.confirm(`Report this message from ${name}?`)) return;
    try {
      await api.post('/api/feedback/submit', {
        room_id: room.id, sport: room.sport, category: 'abuse_report', severity: 'high',
        message: `Reported ${name}: ${message}`, answers: { reported_user_id: userId },
      });
      setNotice('Reported. Thanks for telling us.');
    } catch (e) {
      setNotice(errorText(e, "Couldn't send the report. Try again."));
    }
  }

  const stage = (
    <VoiceStage voice={voice} signedIn={!!user} isFootball={!isTopic && room.sport === 'football'} isTopic={isTopic} onSignIn={openAuthModal} onRemove={removePerson} />
  );
  const chat = (
    <div className="flex flex-col min-h-0" style={{ flex: 1 }}>
      <div className="flex-1 min-h-0">
        <ChatPanel
          onSendChat={sendChat}
          messages={visible}
          onRemove={isHost ? removePerson : undefined}
          onReport={!isHost ? report : undefined}
        />
      </div>
      <Reactions onReact={sendReaction} delay={voice.delay} />
      <ChatInput onSendChat={sendChat} onSignIn={openAuthModal} />
    </div>
  );

  return (
    <>
      {showStats && <ScorecardModal roomId={room.id} roomName={room.match_name} onClose={() => setShowStats(false)} />}
      <div className="flex flex-col" style={{ paddingTop: 60, height: '100dvh', overflow: 'hidden' }}>
        <div className="flex items-center shrink-0" style={{ gap: 10, padding: '10px 16px', background: 'var(--bg2)' }}>
          <div className="flex-1 min-w-0 truncate" style={{ fontSize: 13, color: 'var(--text2)' }}>
            {[isTopic ? title : room.league, fanCount > 0 && `${fanCount} here`].filter(Boolean).join(' · ')}
          </div>
          {!isTopic && (
            <button onClick={() => setShowStats(true)} className="btn btn-surface" style={{ padding: '7px 12px', fontSize: 12 }}>
              {voice.delay > 0 ? 'Stats (may spoil)' : 'Match stats'}
            </button>
          )}
          {isHost && room.status !== 'closed' && (
            <button
              onClick={endRoom}
              disabled={closing}
              className="btn btn-surface"
              style={{ padding: '7px 12px', fontSize: 12, color: 'var(--red, #c00)' }}
              title="Close this room for everyone"
            >
              {closing ? 'Closing…' : 'End room'}
            </button>
          )}
          <ShareRoomButton roomId={room.id} matchName={title} />
        </div>

        {isMobile ? (
          <>
            {!isTopic && <div className="shrink-0"><ScoreStrip room={room} score={score} /></div>}
            <div className="shrink-0" style={{ maxHeight: '48dvh', overflowY: 'auto', borderBottom: '1px solid var(--border)' }}>{stage}</div>
            {chat}
          </>
        ) : (
          <div className="flex min-h-0" style={{ flex: 1 }}>
            <div className="min-w-0" style={{ flex: 1, overflowY: 'auto' }}>
              {!isTopic && <ScoreStrip room={room} score={score} />}
              <div style={{ maxWidth: 640, margin: '24px auto 0' }}>{stage}</div>
            </div>
            <div className="flex flex-col" style={{ width: 380, borderLeft: '1px solid var(--border)' }}>{chat}</div>
          </div>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="fixed left-1/2"
          style={{ top: 72, transform: 'translateX(-50%)', zIndex: 950, width: 'max-content', maxWidth: 'calc(100vw - 32px)', padding: '11px 18px', borderRadius: 12, background: 'var(--text)', color: 'var(--bg)', fontSize: 13, fontWeight: 600 }}
        >
          {notice}
        </div>
      )}
    </>
  );
}
