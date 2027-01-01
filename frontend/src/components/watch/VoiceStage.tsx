import { useState } from 'react';
import type { Person, VoiceRoom } from '../../hooks/useVoiceRoom';
import { SyncPanel } from './SyncPanel';

const FONT = "'Cabinet Grotesk', sans-serif";

function initials(name: string) {
  return name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();
}

function MicIcon({ off }: { off?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v4" />
      {off && <line x1="3" y1="3" x2="21" y2="21" />}
    </svg>
  );
}

function Avatar({ person, onClick }: { person: Person; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      aria-label={onClick ? `Manage ${person.name}` : undefined}
      className="flex flex-col items-center"
      style={{ width: 76, background: 'none', border: 'none', color: 'var(--text)', padding: 0 }}
    >
      <div
        className="flex items-center justify-center relative"
        style={{
          width: 56, height: 56, borderRadius: 18, fontFamily: FONT, fontSize: 18, fontWeight: 800,
          background: 'var(--surface3)',
          boxShadow: person.speaking ? '0 0 0 3px var(--bg), 0 0 0 6px var(--green)' : 'none',
          transition: 'box-shadow 120ms ease',
        }}
      >
        {initials(person.name)}
        {!person.micOn && (
          <span
            className="flex items-center justify-center"
            style={{ position: 'absolute', right: -5, bottom: -5, width: 22, height: 22, borderRadius: 11, background: 'var(--bg)', color: 'var(--muted)', transform: 'scale(0.9)' }}
          >
            <span style={{ transform: 'scale(0.7)', display: 'flex' }}><MicIcon off /></span>
          </span>
        )}
      </div>
      <div className="truncate w-full text-center" style={{ fontSize: 12, fontWeight: 600, marginTop: 8 }}>
        {person.isMe ? 'You' : person.name.split(' ')[0]}
      </div>
      <div style={{ fontSize: 11, color: person.role === 'host' ? 'var(--green)' : 'var(--muted)' }}>
        {person.role === 'host' ? 'Host' : 'On stage'}
      </div>
    </Tag>
  );
}

interface Props {
  voice: VoiceRoom;
  signedIn: boolean;
  isFootball: boolean;
  /** Topic rooms have no live score — fallback copy drops the "live scores" line. */
  isTopic?: boolean;
  onSignIn: () => void;
  onRemove: (identity: string, name: string) => void;
}

export function VoiceStage({ voice, signedIn, isFootball, isTopic, onSignIn, onRemove }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const [showSync, setShowSync] = useState(false);
  const { people, me, onStage, state } = voice;
  const joined = state === 'joined' || state === 'reconnecting';
  const isHost = me?.role === 'host';

  const stage = people
    .filter((p) => p.role !== 'listener')
    .sort((a, b) => Number(b.role === 'host') - Number(a.role === 'host'));
  const hands = people.filter((p) => p.hand !== null && p.role === 'listener').sort((a, b) => a.hand! - b.hand!);
  const listeners = people.length - stage.length;
  const target = people.find((p) => p.identity === picked);

  if (voice.enabled === null) return <div style={{ height: 120 }} />;
  if (!voice.enabled) {
    return (
      <div style={{ padding: '14px 16px', fontSize: 13, color: 'var(--muted)' }}>
        Voice isn't available right now. {isTopic ? 'Chat still works.' : 'Chat and live scores still work.'}
      </div>
    );
  }

  // ── Not listening yet ──
  if (!joined) {
    const { stage: on, listeners: n } = voice.preview;
    const names = on.map((p) => p.name.split(' ')[0]);
    const who = names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(' and ');
    return (
      <div className="flex flex-col items-center text-center" style={{ padding: '22px 16px' }}>
        <div style={{ fontFamily: FONT, fontSize: 18, fontWeight: 800, marginBottom: 4 }}>
          {names.length ? `${who} ${names.length > 1 ? 'are' : 'is'} on stage` : "The host isn't here yet"}
        </div>
        <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 16 }}>
          {n > 0 ? `${n} listening` : 'Listen in your browser. No sign-in needed.'}
        </div>
        <button
          className="btn btn-primary"
          onClick={voice.join}
          disabled={state === 'joining'}
          style={{ padding: '13px 34px', fontSize: 15, opacity: state === 'joining' ? 0.6 : 1 }}
        >
          {state === 'joining' ? 'Joining…' : 'Listen live'}
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '16px 16px 14px' }}>
      <div className="flex items-center justify-between" style={{ marginBottom: 14, fontSize: 12, color: 'var(--text2)' }}>
        <span>{state === 'reconnecting' ? 'Reconnecting…' : `${listeners} listening`}</span>
        <button onClick={voice.leave} style={{ background: 'none', border: 'none', color: 'var(--red)', fontSize: 13, fontWeight: 600, padding: '4px 0' }}>
          Leave audio
        </button>
      </div>

      {stage.length > 0 ? (
        <div className="flex flex-wrap justify-center" style={{ gap: '16px 10px' }}>
          {stage.map((p) => (
            <Avatar key={p.identity} person={p} onClick={isHost && p.role !== 'host' ? () => setPicked(picked === p.identity ? null : p.identity) : undefined} />
          ))}
        </div>
      ) : (
        <div className="text-center" style={{ padding: '10px 0 14px', fontSize: 13, color: 'var(--text2)' }}>
          The host isn't here yet. Stay on and you'll hear them when they start.
        </div>
      )}

      {isHost && target && (
        <div className="flex items-center flex-wrap" style={{ gap: 8, marginTop: 16, padding: 12, borderRadius: 12, background: 'var(--surface)' }}>
          <span className="flex-1 truncate" style={{ fontSize: 13, fontWeight: 600, minWidth: 90 }}>{target.name}</span>
          {target.micOn && <button className="btn btn-surface" onClick={() => voice.mute(target.identity)}>Mute</button>}
          <button className="btn btn-surface" onClick={() => { void voice.setStage(target.identity, false); setPicked(null); }}>To audience</button>
          <button className="btn btn-surface" style={{ color: 'var(--red)' }} onClick={() => { onRemove(target.identity, target.name); setPicked(null); }}>Remove</button>
        </div>
      )}

      {isHost && hands.length > 0 && (
        <div style={{ marginTop: 16, borderRadius: 12, background: 'var(--surface)', padding: '4px 12px' }}>
          {hands.map((p) => (
            <div key={p.identity} className="flex items-center" style={{ gap: 10, padding: '8px 0' }}>
              <span className="flex-1 truncate" style={{ fontSize: 13 }}><strong>{p.name}</strong> wants to talk</span>
              <button className="btn btn-primary" style={{ padding: '7px 14px' }} onClick={() => voice.setStage(p.identity, true)}>Bring up</button>
            </div>
          ))}
        </div>
      )}

      {/* ── My controls ── */}
      <div className="flex justify-center flex-wrap" style={{ gap: 10, marginTop: 18 }}>
        {onStage ? (
          <button
            onClick={voice.toggleMic}
            aria-pressed={me!.micOn}
            className={`btn flex items-center ${me!.micOn ? 'btn-primary' : 'btn-surface'}`}
            style={{ gap: 8, padding: '12px 22px', fontSize: 14, color: me!.micOn ? undefined : 'var(--text)' }}
          >
            <MicIcon off={!me!.micOn} /> {me!.micOn ? 'Mic is on' : 'Tap to talk'}
          </button>
        ) : signedIn && !me?.identity.startsWith('guest-') ? (
          <button
            onClick={() => voice.raiseHand(me?.hand === null)}
            aria-pressed={me?.hand !== null}
            className={`btn ${me?.hand !== null ? 'btn-primary' : 'btn-surface'}`}
            style={{ padding: '12px 20px', fontSize: 14, color: me?.hand !== null ? undefined : 'var(--text)' }}
          >
            {me?.hand !== null ? 'Hand raised' : 'Raise hand to talk'}
          </button>
        ) : (
          <button
            // Already signed in but joined as a guest: rejoin under the account.
            onClick={signedIn ? async () => { await voice.leave(); void voice.join(); } : onSignIn}
            className="btn btn-surface"
            style={{ padding: '12px 20px', fontSize: 14, color: 'var(--text)' }}
          >
            {signedIn ? 'Rejoin to talk' : 'Sign in to talk'}
          </button>
        )}
        {!isTopic && (isHost || !onStage) && (
          <button
            onClick={() => setShowSync((v) => !v)}
            aria-expanded={showSync}
            className="btn btn-surface"
            style={{ padding: '12px 20px', fontSize: 14, color: voice.delay > 0 ? 'var(--green)' : 'var(--text)' }}
          >
            {isHost ? 'Set match clock' : voice.delay > 0 ? `Synced, ${voice.delay}s delay` : 'Avoid spoilers'}
          </button>
        )}
        {me?.role === 'speaker' && (
          <button onClick={() => voice.setStage(me.identity, false)} className="btn btn-surface" style={{ padding: '12px 20px', fontSize: 14, color: 'var(--text)' }}>
            Step down
          </button>
        )}
      </div>

      {showSync && !isTopic && (isHost || !onStage) && (
        <SyncPanel voice={voice} isHost={isHost} isFootball={isFootball} onDone={() => setShowSync(false)} />
      )}

      {onStage && !isTopic && (
        <div className="text-center" style={{ marginTop: 12, fontSize: 12, color: 'var(--text2)', lineHeight: 1.5 }}>
          Use headphones so the match commentary doesn't leak in.
          {me?.role === 'speaker' && ' You hear everyone live here, so goals may reach you early.'}
        </div>
      )}
    </div>
  );
}
