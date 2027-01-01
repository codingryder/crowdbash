import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../lib/api';
import type { Room } from '../types';
import { useAuth } from '../hooks/useAuth';
import { useSeo } from '../hooks/useSeo';
import { WatchCard } from '../components/watch/WatchCard';

const FONT = "'Cabinet Grotesk', sans-serif";

const time = (r: Room) => (r.match_date ? new Date(r.match_date).getTime() : Infinity);

function Matches({ title, rooms }: { title: string; rooms: Room[] }) {
  if (rooms.length === 0) return null;
  return (
    <section style={{ marginBottom: 40 }}>
      <h2 style={{ fontFamily: FONT, fontSize: 20, fontWeight: 800, marginBottom: 14 }}>{title}</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {rooms.map((r) => <WatchCard key={r.id} room={r} />)}
      </div>
    </section>
  );
}

export function WatchHomePage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const { user } = useAuth();

  useSeo({
    title: 'Crowdbash: live voice rooms on anything',
    description: 'Drop into live voice rooms free, no sign-in. Sign in to start a room on any topic, or join fellow fans for a football watchalong — live scores, chat, no spoilers.',
    path: '/',
  });

  useEffect(() => {
    let stop = false;
    async function load(retry = 0) {
      try {
        const { data } = await api.get('/api/rooms/', { params: { admin_created: true } });
        if (stop) return;
        setRooms(Array.isArray(data) ? data : []);
        setState('ready');
      } catch {
        // The server may be waking up
        if (retry < 3) { await new Promise((r) => setTimeout(r, 3000)); if (!stop) void load(retry + 1); }
        else if (!stop) setState('failed');
      }
    }
    void load();
    return () => { stop = true; };
  }, []);

  // Football first within every group
  const order = (a: Room, b: Room) => Number(a.sport !== 'football') - Number(b.sport !== 'football') || time(a) - time(b);
  const live = rooms.filter((r) => r.status === 'locked').sort(order);
  const upcoming = rooms.filter((r) => r.status === 'open').sort((a, b) => time(a) - time(b));
  const football = upcoming.filter((r) => r.sport === 'football').slice(0, 6);
  const cricket = upcoming.filter((r) => r.sport === 'cricket').slice(0, 4);
  const next = live[0] || football[0] || cricket[0];

  return (
    <main style={{ paddingTop: 60 }}>
      <div style={{ maxWidth: 880, margin: '0 auto', padding: '0 16px' }}>
        <section style={{ padding: 'clamp(48px, 9vw, 96px) 0 clamp(36px, 6vw, 64px)' }}>
          <h1 style={{ fontFamily: FONT, fontSize: 'clamp(42px, 8vw, 76px)', fontWeight: 900, lineHeight: 1, letterSpacing: '-2px', marginBottom: 20 }}>
            Live voice rooms.<br />On anything.
          </h1>
          <p style={{ fontSize: 17, lineHeight: 1.6, color: 'var(--text2)', maxWidth: 520, marginBottom: 28 }}>
            Drop in free — no sign-in to listen. Sign in to start a room on any topic, or join
            fellow fans for a live football watchalong.
          </p>
          <div className="flex flex-wrap" style={{ gap: 12 }}>
            {next ? (
              <>
                <Link to={`/room/${next.id}`} className="btn btn-primary no-underline inline-block" style={{ padding: '15px 30px', fontSize: 16 }}>
                  {next.status === 'locked' ? `Listen to ${next.match_name}` : `Next up: ${next.match_name}`}
                </Link>
                {user && (
                  <Link to="/start-room" className="btn btn-surface no-underline inline-block" style={{ padding: '15px 30px', fontSize: 16 }}>
                    Start a room
                  </Link>
                )}
              </>
            ) : user ? (
              <Link to="/start-room" className="btn btn-primary no-underline inline-block" style={{ padding: '15px 30px', fontSize: 16 }}>
                Start a room
              </Link>
            ) : null}
          </div>
        </section>

        {state === 'loading' && <div style={{ color: 'var(--text2)', paddingBottom: 60 }}>Loading matches…</div>}
        {state === 'failed' && <div style={{ color: 'var(--text2)', paddingBottom: 60 }}>Couldn't load matches. Refresh to try again.</div>}
        {state === 'ready' && !next && (
          <div style={{ color: 'var(--text2)', paddingBottom: 60 }}>
            No match rooms open right now. {user ? <>Start one of your own above, or <Link to="/games" style={{ color: 'var(--green)' }}>see the fixtures</Link>.</> : <Link to="/games" style={{ color: 'var(--green)' }}>See live scores and fixtures</Link>}
          </div>
        )}

        <Matches title="Live now" rooms={live} />
        <Matches title="Upcoming football" rooms={football} />
        <Matches title="Upcoming cricket" rooms={cricket} />
      </div>

      <section style={{ background: 'var(--bg2)', marginTop: 24 }}>
        <div className="grid grid-cols-1 md:grid-cols-3" style={{ maxWidth: 880, margin: '0 auto', padding: '56px 16px', gap: 32 }}>
          {[
            { t: 'Listen free', d: 'Open a room link and tap Listen. There is no app, and no sign-in.' },
            { t: 'Start on any topic', d: 'Sign in, pick a topic, go live. A post-match reaction, a show, a niche — anything you can talk about.' },
            { t: 'Watchalongs without spoilers', d: 'For a football match, sync your clock to the host so voice, chat and score line up with your screen.' },
          ].map((x) => (
            <div key={x.t}>
              <h3 style={{ fontFamily: FONT, fontSize: 17, fontWeight: 800, marginBottom: 8 }}>{x.t}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--text2)' }}>{x.d}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
