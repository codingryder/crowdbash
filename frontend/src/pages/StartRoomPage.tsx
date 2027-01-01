import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { useSeo } from '../hooks/useSeo';
import { useAuthStore } from '../store/authStore';

const FONT = "'Cabinet Grotesk', sans-serif";
const MAX_LEN = 80;

export function StartRoomPage() {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Landing page cards (hot topics, upcoming matches) seed the input with
  // ?topic=… so a visitor who already picked an idea isn't asked for it again.
  const seed = (params.get('topic') || '').slice(0, MAX_LEN);
  const [topic, setTopic] = useState(seed);
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useSeo({
    title: 'Start a live voice room | Crowdbash',
    description: 'Start a live voice room on anything — a match, a show, or any topic. Free, in your browser.',
    path: '/start-room',
  });

  // Open the auth modal when the user isn't signed in. Reads the store's
  // setter directly so the effect deps stay stable (useAuth returns fresh
  // function refs each render, which looped the effect).
  useEffect(() => {
    if (!isLoading && !user) useAuthStore.getState().setShowAuthModal(true);
  }, [isLoading, user]);

  if (isLoading) {
    return (
      <main style={{ paddingTop: 60 }}>
        <div style={{ maxWidth: 520, margin: '0 auto', padding: '40px 16px', color: 'var(--text2)' }}>Loading…</div>
      </main>
    );
  }

  if (!user) {
    return (
      <main style={{ paddingTop: 60 }}>
        <div style={{ maxWidth: 520, margin: '0 auto', padding: '40px 16px', color: 'var(--text2)' }}>
          Sign in to start a room. <Link to="/" style={{ color: 'var(--green)' }}>Back to home</Link>
        </div>
      </main>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const trimmed = topic.trim();
    if (!trimmed) { setErr('Add a topic first.'); return; }
    setErr(null);
    setSubmitting(true);
    try {
      const { data } = await api.post('/api/rooms/topic', { topic: trimmed });
      if (data?.id) navigate(`/room/${data.id}`);
      else setErr("Couldn't start the room. Try again.");
    } catch (e) {
      const res = (e as { response?: { status?: number; data?: { detail?: string } } })?.response;
      if (res?.status === 403 && /verify/i.test(res?.data?.detail || '')) {
        setErr('Please verify your email first — check your inbox for the link.');
      } else {
        setErr(res?.data?.detail || "Couldn't start the room. Try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const left = MAX_LEN - topic.length;

  return (
    <main style={{ paddingTop: 60 }}>
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '48px 16px' }}>
        <h1 style={{ fontFamily: FONT, fontSize: 36, fontWeight: 900, lineHeight: 1.1, letterSpacing: '-1px', marginBottom: 14 }}>
          Start a room
        </h1>
        <p style={{ fontSize: 15, lineHeight: 1.6, color: 'var(--text2)', marginBottom: 24 }}>
          Pick a topic. Anyone with the link can listen free. If they ask to speak,
          you choose who comes on stage. Please keep it legal and not abusive.
        </p>

        <form onSubmit={submit}>
          <label htmlFor="topic" style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 8 }}>
            Topic
          </label>
          <input
            id="topic"
            type="text"
            value={topic}
            onChange={(e) => { setTopic(e.target.value.slice(0, MAX_LEN)); setErr(null); }}
            placeholder="e.g. Arsenal vs City post-match, best drumming ever, tax deadline tips"
            maxLength={MAX_LEN}
            autoFocus
            disabled={submitting}
            style={{
              width: '100%', padding: '12px 14px', fontSize: 16,
              background: 'var(--bg2)', color: 'var(--text)',
              border: '1px solid var(--border)', borderRadius: 10, outline: 'none',
            }}
          />
          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text2)', display: 'flex', justifyContent: 'space-between' }}>
            <span>3–{MAX_LEN} characters. No links.</span>
            <span style={{ color: left < 10 ? 'var(--red, #c00)' : 'var(--text2)' }}>{left}</span>
          </div>

          {err && (
            <div role="alert" style={{ marginTop: 14, padding: '10px 12px', borderRadius: 10, background: 'rgba(200,0,0,0.08)', color: 'var(--red, #c00)', fontSize: 14 }}>
              {err}
            </div>
          )}

          <div className="flex" style={{ marginTop: 20, gap: 10 }}>
            <button type="submit" disabled={submitting || !topic.trim()} className="btn btn-primary" style={{ padding: '13px 24px', fontSize: 15 }}>
              {submitting ? 'Starting…' : 'Start room'}
            </button>
            <Link to="/" className="btn btn-surface no-underline inline-block" style={{ padding: '13px 20px', fontSize: 15 }}>
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </main>
  );
}
