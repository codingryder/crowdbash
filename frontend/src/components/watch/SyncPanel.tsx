import { useState } from 'react';
import type { SyncResult, VoiceRoom } from '../../hooks/useVoiceRoom';
import { useTick } from '../../hooks/useDelayed';
import { MAX_DELAY } from '../../lib/voiceSink';

/** "67:30" → 4050. Null if it isn't a match clock. */
function parseClock(text: string): number | null {
  const m = text.trim().match(/^(\d{1,3})[:.](\d{2})$/);
  if (!m || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function describe(r: SyncResult): string {
  switch (r.kind) {
    case 'delayed': return `Done. Voice, chat and score now run ${r.seconds}s later, in step with your screen.`;
    case 'ahead': return `Your stream is ${r.seconds}s ahead of the host. Pause it for ${r.seconds} seconds to line up.`;
    case 'matched': return "You're already in step with the host.";
    case 'mismatch': return "That's too far from the host's clock. Check the time you typed, or set the delay below.";
  }
}

interface Props { voice: VoiceRoom; isHost: boolean; isFootball: boolean; onDone: () => void }

export function SyncPanel({ voice, isHost, isFootball, onDone }: Props) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const showClock = isHost || (isFootball && voice.hasClock);
  useTick(isHost && voice.hasClock);

  async function submit() {
    const seconds = parseClock(text);
    if (seconds === null) { setResult('Type the clock as minutes:seconds, like 23:10.'); return; }
    if (isHost) {
      if (await voice.setClock(seconds)) { setText(''); onDone(); }
    } else {
      setResult(describe(voice.matchClock(seconds)));
    }
  }

  return (
    <div style={{ marginTop: 16, padding: 16, borderRadius: 14, background: 'var(--surface)' }}>
      {showClock && (
        <>
          <label htmlFor="match-clock" style={{ display: 'block', fontSize: 13, lineHeight: 1.5, color: 'var(--text)', marginBottom: 10 }}>
            {isHost
              ? 'Type a time a few seconds ahead of the clock on your screen. Tap Set when your clock reaches it. Do this again after half-time.'
              : 'Type a time a few seconds ahead of the clock on your screen. Tap Match when your clock reaches it.'}
          </label>
          <div className="flex" style={{ gap: 8 }}>
            <input
              id="match-clock"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              placeholder="23:10"
              autoComplete="off"
              style={{ flex: 1, minWidth: 0, background: 'var(--bg)', border: '1px solid var(--border2)', borderRadius: 9, padding: '10px 14px', fontSize: 16, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}
            />
            <button className="btn btn-primary" onClick={submit}>{isHost ? 'Set' : 'Match'}</button>
          </div>
          {isHost && voice.hasClock && (
            <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 10, fontVariantNumeric: 'tabular-nums' }}>
              The room is matching to {formatClock(voice.hostClock()!)}
            </div>
          )}
        </>
      )}

      {result && <div role="status" style={{ fontSize: 13, lineHeight: 1.5, marginTop: 10, color: 'var(--green)' }}>{result}</div>}

      {!isHost && (
        <div style={{ marginTop: showClock ? 18 : 0 }}>
          <div className="flex justify-between" style={{ fontSize: 13, marginBottom: 8 }}>
            <label htmlFor="voice-delay">{showClock ? 'Or set the delay yourself' : 'Hearing things before you see them? Add a delay.'}</label>
            <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{voice.delay}s</span>
          </div>
          <input
            id="voice-delay"
            type="range"
            min={0}
            max={MAX_DELAY}
            value={voice.delay}
            onChange={(e) => { setResult(null); voice.setDelay(Number(e.target.value)); }}
            style={{ width: '100%', accentColor: '#2dd67a' }}
          />
        </div>
      )}
    </div>
  );
}
