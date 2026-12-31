import type { RemoteTrack } from 'livekit-client';

export const MAX_DELAY = 90; // seconds

/**
 * Plays every remote voice, optionally delayed so it lines up with a
 * listener whose stream runs behind the host's.
 *
 * With no delay it uses plain <audio> elements, which keep playing when a
 * phone locks. With a delay, voices go through one shared DelayNode and the
 * elements stay attached but muted: browsers don't feed remote WebRTC audio
 * into Web Audio unless an element is also consuming it.
 */
export class VoiceSink {
  private ctx: AudioContext;
  private delayNode: DelayNode | null = null;
  private delay = 0;
  private voices = new Map<string, {
    track: RemoteTrack;
    el: HTMLAudioElement;
    source: MediaStreamAudioSourceNode | null;
  }>();

  /** Must be created inside a tap/click handler or browsers block audio. */
  constructor() {
    this.ctx = new AudioContext();
    void this.ctx.resume();
  }

  add(track: RemoteTrack) {
    if (!track.sid || this.voices.has(track.sid)) return;
    const el = document.createElement('audio');
    el.autoplay = true;
    el.setAttribute('playsinline', '');
    track.attach(el);
    this.voices.set(track.sid, { track, el, source: null });
    this.route(track.sid);
  }

  remove(track: RemoteTrack) {
    const voice = track.sid ? this.voices.get(track.sid) : undefined;
    if (!voice || !track.sid) return;
    voice.source?.disconnect();
    track.detach(voice.el);
    this.voices.delete(track.sid);
  }

  setDelay(seconds: number) {
    const next = Math.min(Math.max(seconds, 0), MAX_DELAY);
    if (next === this.delay) return;
    this.delay = next;
    if (next > 0) {
      if (!this.delayNode) {
        this.delayNode = this.ctx.createDelay(MAX_DELAY);
        this.delayNode.connect(this.ctx.destination);
      }
      this.delayNode.delayTime.setValueAtTime(next, this.ctx.currentTime);
      void this.ctx.resume();
    } else if (this.delayNode) {
      // Drop the node so already-buffered speech doesn't play on top of live.
      this.delayNode.disconnect();
      this.delayNode = null;
    }
    this.voices.forEach((_, sid) => this.route(sid));
  }

  close() {
    this.voices.forEach((v) => {
      v.source?.disconnect();
      v.track.detach(v.el);
    });
    this.voices.clear();
    void this.ctx.close();
  }

  private route(sid: string) {
    const voice = this.voices.get(sid);
    if (!voice) return;
    voice.el.muted = this.delayNode !== null;
    if (this.delayNode) {
      if (!voice.source) {
        voice.source = this.ctx.createMediaStreamSource(new MediaStream([voice.track.mediaStreamTrack]));
        voice.source.connect(this.delayNode);
      }
    } else if (voice.source) {
      voice.source.disconnect();
      voice.source = null;
    }
  }
}
