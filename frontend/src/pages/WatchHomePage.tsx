import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../lib/api';
import type { Room } from '../types';
import { useAuth } from '../hooks/useAuth';
import { useSeo } from '../hooks/useSeo';
import { WatchCard } from '../components/watch/WatchCard';

const FONT = "'Cabinet Grotesk', sans-serif";

/** Curated topic ideas shown on the landing page. Clicking one opens
 * /start-room with the topic prefilled. Keep these evergreen — they become
 * visible to every signed-out visitor, so nothing that dates fast or names a
 * specific match. Anything that reads as a prompt, not a headline. */
const HOT_TOPICS = [
  'Premier League gameweek review',
  'Champions League hot takes',
  'India cricket XI debates',
  'Startup life wins and losses',
  'Books and podcasts worth the time',
  'Bangalore traffic stories',
];

interface LiveMatch {
  match_id: string;
  match_name: string;
  sport: 'cricket' | 'football';
  league: string;
  match_date: string;
  status: string;
}

const time = (r: Room) => (r.match_date ? new Date(r.match_date).getTime() : Infinity);
const mtime = (m: LiveMatch) => (m.match_date ? new Date(m.match_date).getTime() : Infinity);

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

/** Upcoming football matches the user can host a watchalong on. Shown only
 * for matches that don't yet have a Room in the backend, to avoid duplicating
 * the Upcoming-football rooms list above. */
function UpcomingMatchesToHost({ matches, user }: { matches: LiveMatch[]; user: unknown }) {
  if (matches.length === 0) return null;
  return (
    <section style={{ marginBottom: 40 }}>
      <h2 style={{ fontFamily: FONT, fontSize: 20, fontWeight: 800, marginBottom: 4 }}>Host a watchalong</h2>
      <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 14 }}>
        Upcoming football — {user ? 'open a room for one and we\'ll send listeners your way.' : 'sign in to host one; listeners join free.'}
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {matches.map((m) => {
          const topic = `${m.match_name} — watchalong`;
          const when = m.match_date ? new Date(m.match_date).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
          return (
            <Link
              key={m.match_id}
              to={`/start-room?topic=${encodeURIComponent(topic)}`}
              className="flex items-center no-underline"
              style={{ gap: 16, padding: '16px 18px', background: 'var(--surface)', borderRadius: 'var(--radius)' }}
            >
              <div className="flex-1 min-w-0">
                <div style={{ fontSize: 12, marginBottom: 6, color: 'var(--text2)' }}>
                  {when}{m.league ? ` · ${m.league}` : ''}
                </div>
                <div className="truncate" style={{ fontFamily: FONT, fontSize: 17, fontWeight: 800 }}>
                  {m.match_name}
                </div>
              </div>
              <span className="btn btn-surface shrink-0" style={{ color: 'var(--text)' }}>
                Host it
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function HotTopics() {
  return (
    <section style={{ marginBottom: 40 }}>
      <h2 style={{ fontFamily: FONT, fontSize: 20, fontWeight: 800, marginBottom: 4 }}>Start a room on…</h2>
      <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 14 }}>
        Pick an idea or write your own. Goes live in seconds.
      </p>
      <div className="flex flex-wrap" style={{ gap: 8 }}>
        {HOT_TOPICS.map((t) => (
          <Link
            key={t}
            to={`/start-room?topic=${encodeURIComponent(t)}`}
            className="no-underline"
            style={{
              padding: '10px 16px',
              background: 'var(--surface)',
              color: 'var(--text)',
              borderRadius: 999,
              fontSize: 14,
              border: '1px solid var(--border)',
            }}
          >
            {t}
          </Link>
        ))}
        <Link
          to="/start-room"
          className="no-underline"
          style={{
            padding: '10px 16px',
            background: 'transparent',
            color: 'var(--green)',
            borderRadius: 999,
            fontSize: 14,
            border: '1px solid var(--green)',
          }}
        >
          Your own topic →
        </Link>
      </div>
    </section>
  );
}

export function WatchHomePage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [upcomingMatches, setUpcomingMatches] = useState<LiveMatch[]>([]);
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
        // Both admin-match rooms and user-topic rooms land in the same fetch —
        // no admin_created filter. Fetching upstream football matches in
        // parallel; if that one fails we still render the rooms list.
        const [roomsResp, matchesResp] = await Promise.all([
          api.get('/api/rooms/'),
          api.get('/api/matches/live').catch(() => ({ data: { live: [], upcoming: [] } })),
        ]);
        if (stop) return;
        setRooms(Array.isArray(roomsResp.data) ? roomsResp.data : []);
        const up = Array.isArray(matchesResp.data?.upcoming) ? matchesResp.data.upcoming : [];
        setUpcomingMatches(up.filter((m: LiveMatch) => m.sport === 'football'));
        setState('ready');
      } catch {
        if (retry < 3) { await new Promise((r) => setTimeout(r, 3000)); if (!stop) void load(retry + 1); }
        else if (!stop) setState('failed');
      }
    }
    void load();
    return () => { stop = true; };
  }, []);

  // Football first within every group so the watchalong flagship reads first.
  const order = (a: Room, b: Room) => Number(a.sport !== 'football') - Number(b.sport !== 'football') || time(a) - time(b);
  const live = rooms.filter((r) => r.status === 'locked').sort(order);
  const upcomingRooms = rooms.filter((r) => r.status === 'open').sort((a, b) => time(a) - time(b));
  const footballRooms = upcomingRooms.filter((r) => r.sport === 'football').slice(0, 6);

  // Upcoming football matches the user could host, minus any that already
  // have a room so we don't show the same fixture twice.
  const roomedMatchIds = new Set(rooms.map((r) => r.match_id).filter(Boolean));
  const _todayStart = new Date(); _todayStart.setHours(0, 0, 0, 0);
  const cutoff = _todayStart.getTime() + 4 * 24 * 60 * 60 * 1000;
  const hostable = upcomingMatches
    .filter((m) => !roomedMatchIds.has(m.match_id))
    .filter((m) => !m.match_date || mtime(m) <= cutoff)
    .sort((a, b) => mtime(a) - mtime(b))
    .slice(0, 4);

  const next = live[0] || footballRooms[0];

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
                  {next.status === 'locked' ? `Listen to ${next.room_type === 'topic' ? (next.topic || 'the live room') : next.match_name}` : `Next up: ${next.match_name}`}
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

        {state === 'loading' && <div style={{ color: 'var(--text2)', paddingBottom: 60 }}>Loading rooms…</div>}
        {state === 'failed' && <div style={{ color: 'var(--text2)', paddingBottom: 60 }}>Couldn't load rooms. Refresh to try again.</div>}

        {state === 'ready' && (
          <>
            <Matches title="Live now" rooms={live} />
            <Matches title="Upcoming football" rooms={footballRooms} />
            <UpcomingMatchesToHost matches={hostable} user={user} />
            <HotTopics />
          </>
        )}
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
