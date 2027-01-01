import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../lib/api';
import type { Room } from '../types';
import { formatMatchDate, splitTeams, teamAbbr, cricketAbbr } from '../types';
import { ScorecardModal } from '../components/room/ScorecardModal';
import { useSeo } from '../hooks/useSeo';
import { FANTASY_ENABLED } from '../lib/features';

interface LiveMatch {
  match_id: string;
  match_name: string;
  sport: 'cricket' | 'football';
  league: string;
  match_format: string;
  venue: string;
  match_date: string;
  status: string; // 'live' | 'upcoming'
  team1: { name: string; score: string; abbr?: string };
  team2: { name: string; score: string; abbr?: string };
  match_status_text: string;
}

/**
 * Match loader: a ball bouncing across the page with a soft shadow and
 * shimmering skeleton cards underneath. Cricket tab gets a 🏏, football
 * gets a ⚽, rooms get a 🏟️.
 */
function MatchLoader({ kind }: { kind: 'cricket' | 'football' | 'rooms' }) {
  const ball = kind === 'football' ? '⚽' : kind === 'cricket' ? '🏏' : '🏟️';
  const label = kind === 'rooms' ? 'Loading rooms' : `Loading ${kind} matches`;
  const accent = kind === 'football' ? 'var(--blue)' : kind === 'cricket' ? 'var(--amber)' : 'var(--green)';
  return (
    <div className="flex flex-col items-center justify-center pt-8 pb-10">
      {/* Ball + shadow */}
      <div style={{ position: 'relative', width: 240, height: 80, marginBottom: 14 }}>
        <div
          style={{
            position: 'absolute', left: '50%', top: 8,
            fontSize: 36, lineHeight: 1, marginLeft: -18,
            animation: 'ballbounce 1.4s cubic-bezier(.5,.05,.5,.95) infinite',
            willChange: 'transform',
            filter: `drop-shadow(0 6px 14px ${accent === 'var(--amber)' ? 'rgba(245,158,11,0.35)' : accent === 'var(--blue)' ? 'rgba(59,130,246,0.35)' : 'rgba(45,214,122,0.35)'})`,
          }}
        >
          {ball}
        </div>
        <div
          style={{
            position: 'absolute', left: '50%', bottom: 6,
            width: 36, height: 6, borderRadius: '50%', marginLeft: -18,
            background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.45) 0%, transparent 70%)',
            animation: 'ballshadow 1.4s cubic-bezier(.5,.05,.5,.95) infinite',
            willChange: 'transform, opacity',
          }}
        />
      </div>

      {/* Label + animated dots */}
      <div className="flex items-center gap-2">
        <span style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 13, fontWeight: 800, letterSpacing: '0.5px', color: 'var(--text)' }}>
          {label}
        </span>
        <span className="flex gap-0.5" style={{ color: accent, fontSize: 16, lineHeight: 1 }}>
          <span style={{ animation: 'dotpulse 1.2s infinite', animationDelay: '0s' }}>•</span>
          <span style={{ animation: 'dotpulse 1.2s infinite', animationDelay: '0.18s' }}>•</span>
          <span style={{ animation: 'dotpulse 1.2s infinite', animationDelay: '0.36s' }}>•</span>
        </span>
      </div>
      <div className="text-[11px] mt-1" style={{ color: 'var(--muted)' }}>Pulling live scores from the source</div>

      {/* Shimmering skeleton cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mt-6 w-full">
        {[0, 1, 2, 3, 4, 5].map(i => (
          <div
            key={i}
            className="rounded-[14px] relative overflow-hidden"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', height: 160 }}
          >
            <div
              style={{
                position: 'absolute', inset: 0,
                background: 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.04) 50%, transparent 100%)',
                animation: `shimmer 1.8s ${i * 0.15}s infinite`,
                willChange: 'transform',
              }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}


type Tab = 'cricket' | 'football' | 'rooms';

export function GamesPage() {
  const [searchParams] = useSearchParams();
  // Football is the default post-pivot — the voice-rooms launch centres on
  // football watchalongs. Cricket stays available to anyone who asks for it.
  const requestedSport = searchParams.get('sport');
  const initialTab: Tab = requestedSport === 'cricket' ? 'cricket'
    : requestedSport === 'football' ? 'football'
    : FANTASY_ENABLED ? 'cricket' : 'football';
  const [tab, setTab] = useState<Tab>(initialTab);

  // Live Matches state
  const [liveMatches, setLiveMatches] = useState<LiveMatch[]>([]);
  const [upcomingMatches, setUpcomingMatches] = useState<LiveMatch[]>([]);
  const [matchesLoading, setMatchesLoading] = useState(true);

  // Live Rooms state (admin-created)
  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);

  // Scorecard modal
  const [selectedMatch, setSelectedMatch] = useState<LiveMatch | null>(null);

  // Fetch live matches from sport APIs
  useEffect(() => {
    async function fetchMatches(retry = 0) {
      try {
        const { data } = await api.get('/api/matches/live');
        if (data.live) setLiveMatches(data.live);
        if (data.upcoming) setUpcomingMatches(data.upcoming);
      } catch {
        if (retry < 2) { await new Promise(r => setTimeout(r, 3000)); return fetchMatches(retry + 1); }
      } finally { setMatchesLoading(false); }
    }
    fetchMatches();
  }, []);

  // Fetch admin-created rooms
  useEffect(() => {
    async function fetchRooms(retry = 0) {
      try {
        const { data } = await api.get('/api/rooms/', { params: { admin_created: true } });
        if (Array.isArray(data)) setRooms(data);
      } catch {
        if (retry < 2) { await new Promise(r => setTimeout(r, 3000)); return fetchRooms(retry + 1); }
      } finally { setRoomsLoading(false); }
    }
    fetchRooms();
  }, []);

  const [leagueFilter, setLeagueFilter] = useState<string>('all');

  // Reset league filter when switching between cricket and football tabs
  useEffect(() => { setLeagueFilter('all'); }, [tab]);

  // Active sport for the matches tabs (cricket or football)
  const activeSport: 'cricket' | 'football' = tab === 'football' ? 'football' : 'cricket';

  useSeo({
    title: !FANTASY_ENABLED
      ? tab === 'rooms'
        ? 'Live watchalong rooms — football & cricket | Crowdbash'
        : tab === 'football'
          ? 'Football fixtures and live watchalong rooms | Crowdbash'
          : 'Cricket fixtures and live watchalong rooms | Crowdbash'
      : tab === 'football'
        ? 'Live & upcoming fantasy football matches | Crowdbash'
        : tab === 'rooms'
          ? 'Free fantasy rooms — cricket & football leagues | Crowdbash'
          : 'Live & upcoming fantasy cricket matches | Crowdbash',
    description: !FANTASY_ENABLED
      ? tab === 'rooms'
        ? 'Live voice watchalongs running right now, plus rooms opening before the next match. Drop in free — no sign-in needed to listen.'
        : `Live scores and upcoming ${activeSport} fixtures. Tap any match with an open room to join a live voice watchalong with other fans.`
      : tab === 'football'
        ? 'Browse live and upcoming fantasy football matches across the Premier League, La Liga, Champions League and more. Pick your squad and play free.'
        : tab === 'rooms'
          ? 'Open fantasy rooms across cricket and football leagues. Free-to-play, skill-based, with live power reshuffles during the match.'
          : 'Browse live and upcoming fantasy cricket matches across the IPL, T20, ODI and Test cricket. Pick your squad and play free.',
    path: tab === 'football' ? '/games?sport=football' : tab === 'cricket' ? '/games?sport=cricket' : '/games',
  });

  // Live: most-recently kicked-off first (descending). Upcoming: soonest first
  // (ascending), capped at "today + next 3 days" (4 calendar days total) so the
  // list stays focused on what's imminent. Sorting upcoming before the
  // per-league cap below keeps the 6 nearest fixtures per league, and makes
  // date groups insert in chronological order instead of in API order. Live
  // matches aren't date-windowed because long-format games (e.g. cricket
  // Tests) can stay live across multiple days.
  const matchTime = (m: LiveMatch) => (m.match_date ? new Date(m.match_date).getTime() : 0);
  const _todayStart = new Date(); _todayStart.setHours(0, 0, 0, 0);
  const upcomingCutoff = _todayStart.getTime() + 4 * 24 * 60 * 60 * 1000;
  const filteredLiveMatches = liveMatches
    .filter(m => m.sport === activeSport)
    .sort((a, b) => matchTime(b) - matchTime(a));
  const filteredUpcomingMatches = upcomingMatches
    .filter(m => m.sport === activeSport)
    .filter(m => !!m.match_date && matchTime(m) <= upcomingCutoff)
    .sort((a, b) => matchTime(a) - matchTime(b));

  // Cross-reference live/upcoming matches with admin-created rooms so we can
  // surface a "Join free room" CTA on any match that has a corresponding room.
  // Match by the upstream match_id (e.g. "espn_740932") which is shared
  // between Match (live scoreboard) and Room (admin-created) records.
  const roomByMatchId = new Map<string, Room>();
  for (const r of rooms) {
    if (r.match_id && (r.status === 'open' || r.status === 'locked')) {
      roomByMatchId.set(r.match_id, r);
    }
  }

  // Get unique leagues from upcoming matches
  const upcomingLeagues = [...new Set(filteredUpcomingMatches.map(m => m.league).filter(Boolean))];

  // Filter upcoming by league, cap 6 per league
  const upcomingByLeague = (() => {
    const matches = leagueFilter === 'all' ? filteredUpcomingMatches : filteredUpcomingMatches.filter(m => m.league === leagueFilter);
    // Cap 6 per league
    const leagueCounts: Record<string, number> = {};
    return matches.filter(m => {
      const lg = m.league || 'Other';
      leagueCounts[lg] = (leagueCounts[lg] || 0) + 1;
      return leagueCounts[lg] <= 6;
    });
  })();

  // Group upcoming matches by date
  const upcomingGrouped = (() => {
    const groups: Record<string, LiveMatch[]> = {};
    for (const m of upcomingByLeague) {
      if (!m.match_date) continue;
      const d = new Date(m.match_date);
      const key = d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
      if (!groups[key]) groups[key] = [];
      groups[key].push(m);
    }
    return groups;
  })();

  // Date label helper
  const getDateLabel = (dateKey: string): string => {
    const today = new Date();
    const tomorrow = new Date(); tomorrow.setDate(today.getDate() + 1);
    const todayStr = today.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    const tomorrowStr = tomorrow.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    if (dateKey === todayStr) return 'Today';
    if (dateKey === tomorrowStr) return 'Tomorrow';
    return dateKey;
  };

  const liveRooms = rooms.filter(r => r.status === 'locked');
  const upcomingRooms = rooms.filter(r => r.status === 'open').sort((a, b) => {
    const da = a.match_date ? new Date(a.match_date).getTime() : Infinity;
    const db = b.match_date ? new Date(b.match_date).getTime() : Infinity;
    return da - db;
  });
  const allRooms = [...liveRooms, ...upcomingRooms];

  const cricketLiveCount = liveMatches.filter(m => m.sport === 'cricket').length;
  const footballLiveCount = liveMatches.filter(m => m.sport === 'football').length;
  const totalLiveMatches = filteredLiveMatches.length;
  const totalLiveRooms = allRooms.length;

  return (
    <div style={{ paddingTop: 60, minHeight: '100vh' }}>
      {/* Header */}
      <div style={{ padding: '24px 16px 0', borderBottom: '1px solid var(--border)' }} className="md:!px-9 md:!pt-10">
        <div style={{ maxWidth: 1080, margin: '0 auto' }}>
          <div className="flex items-end justify-between mb-5">
            <div>
              <h1 style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 38, fontWeight: 900, letterSpacing: '-1.5px', marginBottom: 4 }}>{FANTASY_ENABLED ? 'Games' : 'Matches'}</h1>
              <div className="text-[13px]" style={{ color: 'var(--muted)' }}>
                {!FANTASY_ENABLED && tab === 'rooms' && 'Live voice watchalongs, in progress and opening soon'}
                {!FANTASY_ENABLED && tab === 'cricket' && 'Cricket fixtures — tap a match with an open room to join the watchalong'}
                {!FANTASY_ENABLED && tab === 'football' && 'Football fixtures — tap a match with an open room to join the watchalong'}
                {FANTASY_ENABLED && tab === 'cricket' && '🆓 Free to play · 🏏 Cricket — live scores & upcoming matches'}
                {FANTASY_ENABLED && tab === 'football' && '🆓 Free to play · ⚽ Football — live scores & upcoming matches'}
                {FANTASY_ENABLED && tab === 'rooms' && '🆓 Free to play · 🏟️ Fantasy rooms — build your team & compete'}
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              {totalLiveMatches > 0 && (
                <span className="badge badge-live" style={{ fontSize: 10 }}><span className="animate-pulse-slow">●</span> {totalLiveMatches} LIVE</span>
              )}
            </div>
          </div>

          {/* Tab switcher */}
          <div className="flex gap-0 overflow-x-auto" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
            <button
              onClick={() => setTab('cricket')}
              className="relative bg-transparent border-none cursor-pointer shrink-0"
              style={{
                padding: '10px 16px',
                fontSize: 13,
                fontWeight: 700,
                fontFamily: "'Cabinet Grotesk', sans-serif",
                letterSpacing: '0.5px',
                color: tab === 'cricket' ? 'var(--text)' : 'var(--muted)',
              }}
            >
              🏏 Cricket Matches
              {cricketLiveCount > 0 && (
                <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444' }}>{cricketLiveCount}</span>
              )}
              {tab === 'cricket' && (
                <span className="absolute bottom-0 left-[10%] right-[10%] h-[2px] rounded" style={{ background: 'var(--text)' }} />
              )}
            </button>
            <button
              onClick={() => setTab('football')}
              className="relative bg-transparent border-none cursor-pointer shrink-0"
              style={{
                padding: '10px 16px',
                fontSize: 13,
                fontWeight: 700,
                fontFamily: "'Cabinet Grotesk', sans-serif",
                letterSpacing: '0.5px',
                color: tab === 'football' ? 'var(--text)' : 'var(--muted)',
              }}
            >
              ⚽ Football Matches
              {footballLiveCount > 0 && (
                <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444' }}>{footballLiveCount}</span>
              )}
              {tab === 'football' && (
                <span className="absolute bottom-0 left-[10%] right-[10%] h-[2px] rounded" style={{ background: 'var(--text)' }} />
              )}
            </button>
            <button
              onClick={() => setTab('rooms')}
              className="relative bg-transparent border-none cursor-pointer shrink-0"
              style={{
                padding: '10px 16px',
                fontSize: 13,
                fontWeight: 700,
                fontFamily: "'Cabinet Grotesk', sans-serif",
                letterSpacing: '0.5px',
                color: tab === 'rooms' ? 'var(--text)' : 'var(--muted)',
              }}
            >
              Live Rooms
              {totalLiveRooms > 0 && (
                <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(45,214,122,0.15)', color: '#2dd67a' }}>{totalLiveRooms}</span>
              )}
              {tab === 'rooms' && (
                <span className="absolute bottom-0 left-[10%] right-[10%] h-[2px] rounded" style={{ background: 'var(--text)' }} />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Body */}
      <div style={{ maxWidth: 1080, margin: '0 auto', padding: '16px 16px 60px' }} className="md:!px-9">

        {/* ── TAB 1 & 2: CRICKET / FOOTBALL MATCHES ── */}
        {(tab === 'cricket' || tab === 'football') && (
          <>
            {matchesLoading && <MatchLoader kind={activeSport} />}

            {!matchesLoading && filteredLiveMatches.length > 0 && (
              <>
                <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 11, fontWeight: 700, letterSpacing: '2px', color: 'var(--muted)', marginBottom: 14 }}>LIVE NOW</div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mb-10">
                  {filteredLiveMatches.map(m => (
                    <MatchCard key={m.match_id} match={m} matchedRoom={roomByMatchId.get(m.match_id)} onClick={() => setSelectedMatch(m)} />
                  ))}
                </div>
              </>
            )}

            {!matchesLoading && filteredUpcomingMatches.length > 0 && (
              <>
                <div className="flex items-center justify-between mb-3">
                  <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 11, fontWeight: 700, letterSpacing: '2px', color: 'var(--muted)' }}>UPCOMING</div>
                </div>

                {/* League filter chips */}
                {upcomingLeagues.length > 1 && (
                  <div className="flex gap-1.5 mb-4 flex-wrap">
                    <button
                      onClick={() => setLeagueFilter('all')}
                      className={`fchip ${leagueFilter === 'all' ? 'active' : ''}`}
                      style={{ padding: '5px 14px', fontSize: 11 }}
                    >
                      All
                    </button>
                    {upcomingLeagues.map(lg => (
                      <button
                        key={lg}
                        onClick={() => setLeagueFilter(lg)}
                        className={`fchip ${leagueFilter === lg ? 'active' : ''}`}
                        style={{ padding: '5px 14px', fontSize: 11 }}
                      >
                        {lg.length > 20 ? lg.slice(0, 20) + '…' : lg}
                      </button>
                    ))}
                  </div>
                )}

                {/* Grouped by date */}
                {Object.entries(upcomingGrouped).map(([dateKey, matches]) => (
                  <div key={dateKey} className="mb-6">
                    <div className="flex items-center gap-2 mb-3">
                      <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{getDateLabel(dateKey)}</div>
                      <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                      <div className="text-[10px]" style={{ color: 'var(--muted)' }}>{matches.length} match{matches.length > 1 ? 'es' : ''}</div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {matches.map(m => (
                        <MatchCard key={m.match_id} match={m} matchedRoom={roomByMatchId.get(m.match_id)} onClick={() => setSelectedMatch(m)} />
                      ))}
                    </div>
                  </div>
                ))}
              </>
            )}

            {!matchesLoading && filteredLiveMatches.length === 0 && filteredUpcomingMatches.length === 0 && (
              <div className="text-center py-20">
                <div className="text-3xl mb-4">{activeSport === 'cricket' ? '🏏' : '⚽'}</div>
                <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 18, fontWeight: 800, marginBottom: 4 }}>No {activeSport} matches right now</div>
                <div className="text-[13px]" style={{ color: 'var(--muted)' }}>
                  {FANTASY_ENABLED ? 'Live scores and upcoming fixtures appear here' : 'Live scores and fixtures appear here. In the meantime, start a voice room on anything.'}
                </div>
                {!FANTASY_ENABLED && (
                  <div className="mt-6">
                    <Link to="/start-room" className="btn btn-primary no-underline" style={{ padding: '10px 22px', fontSize: 13 }}>
                      Start a room →
                    </Link>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* ── TAB 3: LIVE ROOMS ── */}
        {tab === 'rooms' && (
          <>
            {roomsLoading && <MatchLoader kind="rooms" />}

            {!roomsLoading && liveRooms.length > 0 && (
              <>
                <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 11, fontWeight: 700, letterSpacing: '2px', color: 'var(--muted)', marginBottom: 14 }}>
                  <span className="animate-pulse-slow" style={{ color: '#ef4444' }}>●</span> {FANTASY_ENABLED ? 'LOCKED — MATCH IN PROGRESS' : 'LIVE NOW'}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mb-10">
                  {liveRooms.map(r => <RoomCard key={r.id} room={r} />)}
                </div>
              </>
            )}

            {!roomsLoading && upcomingRooms.length > 0 && (
              <>
                <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 11, fontWeight: 700, letterSpacing: '2px', color: 'var(--muted)', marginBottom: 14 }}>{FANTASY_ENABLED ? 'OPEN ROOMS — JOIN & BUILD YOUR TEAM' : 'UPCOMING'}</div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mb-10">
                  {upcomingRooms.map(r => <RoomCard key={r.id} room={r} />)}
                </div>
              </>
            )}

            {!roomsLoading && allRooms.length === 0 && (
              <div className="text-center py-20">
                <div className="text-3xl mb-4">🏟️</div>
                <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 18, fontWeight: 800, marginBottom: 4 }}>
                  {FANTASY_ENABLED ? 'No rooms available' : 'No watchalong rooms open right now'}
                </div>
                <div className="text-[13px]" style={{ color: 'var(--muted)' }}>
                  {FANTASY_ENABLED ? 'Fantasy game rooms will appear here when the admin creates them' : 'Watchalong rooms open before the next match. Or start your own room on any topic — it goes live in seconds.'}
                </div>
                {!FANTASY_ENABLED && (
                  <div className="mt-6">
                    <Link to="/start-room" className="btn btn-primary no-underline" style={{ padding: '10px 22px', fontSize: 13 }}>
                      Start a room →
                    </Link>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Scorecard modal for live matches */}
      {selectedMatch && (
        <ScorecardModal
          sport={selectedMatch.sport}
          matchId={selectedMatch.match_id}
          roomName={selectedMatch.match_name}
          onClose={() => setSelectedMatch(null)}
        />
      )}
    </div>
  );
}


/* ── Match Card (for Live Matches tab) ── */
function MatchCard({ match, matchedRoom, onClick }: { match: LiveMatch; matchedRoom?: Room; onClick: () => void }) {
  const t1 = match.team1.name || 'TBD';
  const t2 = match.team2.name || 'TBD';
  const isCricket = match.sport === 'cricket';
  const fallbackAbbr = isCricket ? cricketAbbr : teamAbbr;
  const a1 = match.team1.abbr || fallbackAbbr(t1);
  const a2 = match.team2.abbr || fallbackAbbr(t2);
  const isLive = match.status === 'live';
  const hasRoom = !!matchedRoom;

  return (
    <div
      onClick={onClick}
      className="block cursor-pointer transition-all hover:-translate-y-1"
      style={{
        background: hasRoom ? 'rgba(45,214,122,0.04)' : 'var(--surface)',
        border: hasRoom ? '1px solid rgba(45,214,122,0.4)' : '1px solid var(--border)',
        borderRadius: 'var(--radius)',
        overflow: 'hidden',
      }}
    >
      <div style={{ padding: '18px 18px 14px', borderBottom: hasRoom ? '1px solid rgba(45,214,122,0.18)' : '1px solid var(--border)' }}>
        <div className="flex items-center justify-between mb-3 gap-2">
          {isLive ? (
            <span className="badge badge-live" style={{ fontSize: 10 }}><span className="animate-pulse-slow">●</span> LIVE</span>
          ) : (
            <span className="badge badge-amber" style={{ fontSize: 10 }}>{formatMatchDate(match.match_date)}</span>
          )}
          <div className="flex items-center gap-1.5">
            {hasRoom && (
              <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: '1px', fontFamily: "'Cabinet Grotesk', sans-serif", padding: '3px 8px', borderRadius: 4, color: 'var(--green)', background: 'rgba(45,214,122,0.12)', border: '1px solid rgba(45,214,122,0.3)' }}>
                {FANTASY_ENABLED ? '🆓 ROOM OPEN' : 'ROOM OPEN'}
              </span>
            )}
            <span className="truncate" style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.5px', fontFamily: "'Cabinet Grotesk', sans-serif", padding: '3px 8px', borderRadius: 4, maxWidth: 140, color: isCricket ? 'var(--amber)' : 'var(--blue)', background: isCricket ? 'rgba(245,158,11,0.08)' : 'rgba(59,130,246,0.08)' }}>
              {isCricket ? '🏏' : '⚽'} {(match.match_format || match.league || '').slice(0, 18)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <div className="text-center flex-1">
            <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 24, fontWeight: 900, letterSpacing: '-0.5px' }}>{a1}</div>
            {isLive && match.team1.score ? (
              <div className="text-[11px] font-semibold" style={{ color: 'var(--green)' }}>{match.team1.score}</div>
            ) : (
              <div className="text-[11px]" style={{ color: 'var(--muted)' }}>{t1.length > 14 ? t1.slice(0, 14) + '...' : t1}</div>
            )}
          </div>
          <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 10, fontWeight: 700, color: 'var(--faint)', padding: '0 12px' }}>vs</div>
          <div className="text-center flex-1">
            <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 24, fontWeight: 900, letterSpacing: '-0.5px' }}>{a2}</div>
            {isLive && match.team2.score ? (
              <div className="text-[11px] font-semibold" style={{ color: 'var(--green)' }}>{match.team2.score}</div>
            ) : (
              <div className="text-[11px]" style={{ color: 'var(--muted)' }}>{t2.length > 14 ? t2.slice(0, 14) + '...' : t2}</div>
            )}
          </div>
        </div>

        {isLive && match.match_status_text && (
          <div className="text-center text-[10px] mt-2" style={{ color: 'var(--muted)' }}>
            {match.match_status_text.length > 50 ? match.match_status_text.slice(0, 50) + '...' : match.match_status_text}
          </div>
        )}
      </div>

      <div style={{ padding: '10px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>{match.league || ''}</div>
        {hasRoom ? (
          <Link
            to={`/room/${matchedRoom.id}`}
            onClick={(e) => e.stopPropagation()}
            className="no-underline shrink-0"
            style={{
              fontFamily: "'Cabinet Grotesk', sans-serif",
              fontSize: 11,
              fontWeight: 800,
              color: '#071a0e',
              background: 'var(--green)',
              padding: '6px 12px',
              borderRadius: 7,
              letterSpacing: '0.3px',
            }}
          >
            {FANTASY_ENABLED ? '🆓 ' : ''}{matchedRoom.status === 'locked' ? 'Enter room' : 'Join free room'} →
          </Link>
        ) : (
          <span style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 11, fontWeight: 700, color: 'var(--text)', opacity: 0.5 }}>
            {isLive ? 'View Scorecard →' : 'Details →'}
          </span>
        )}
      </div>
    </div>
  );
}


/* ── Room Card (for Live Rooms tab) ── */
function RoomCard({ room }: { room: Room }) {
  const [t1, t2] = splitTeams(room.match_name);
  const fallbackAbbr = room.sport === 'cricket' ? cricketAbbr : teamAbbr;
  const a1 = fallbackAbbr(t1);
  const a2 = fallbackAbbr(t2);
  const isLocked = room.status === 'locked';
  const isOpen = room.status === 'open';
  const isCricket = room.sport === 'cricket';

  return (
    <Link to={`/room/${room.id}`} className="block no-underline transition-all hover:-translate-y-1" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
      <div style={{ padding: '18px 18px 14px', borderBottom: '1px solid var(--border)' }}>
        <div className="flex items-center justify-between mb-3">
          {isLocked ? (
            <span className="badge badge-live" style={{ fontSize: 10 }}><span className="animate-pulse-slow">●</span> {FANTASY_ENABLED ? 'LOCKED' : 'LIVE'}</span>
          ) : isOpen ? (
            <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 5, background: 'rgba(45,214,122,0.1)', color: 'var(--green)', border: '1px solid rgba(45,214,122,0.3)' }}>OPEN</span>
          ) : (
            <span className="badge badge-amber" style={{ fontSize: 10 }}>{formatMatchDate(room.match_date)}</span>
          )}
          <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '1.5px', fontFamily: "'Cabinet Grotesk', sans-serif", padding: '3px 8px', borderRadius: 4, color: isCricket ? 'var(--amber)' : 'var(--blue)', background: isCricket ? 'rgba(245,158,11,0.08)' : 'rgba(59,130,246,0.08)' }}>
            {isCricket ? '🏏' : '⚽'} {room.match_format || room.league || ''}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <div className="text-center flex-1">
            <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 24, fontWeight: 900, letterSpacing: '-0.5px' }}>{a1}</div>
            <div className="text-[11px]" style={{ color: 'var(--muted)' }}>{t1.length > 12 ? t1.slice(0, 12) + '...' : t1}</div>
          </div>
          <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 10, fontWeight: 700, color: 'var(--faint)', padding: '0 12px' }}>vs</div>
          <div className="text-center flex-1">
            <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 24, fontWeight: 900, letterSpacing: '-0.5px' }}>{a2}</div>
            <div className="text-[11px]" style={{ color: 'var(--muted)' }}>{t2.length > 12 ? t2.slice(0, 12) + '...' : t2}</div>
          </div>
        </div>
      </div>
      <div style={{ padding: '12px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="text-[11px]" style={{ color: 'var(--muted)' }}>{room.league || ''}</div>
        <div className="flex items-center gap-2">
          <span style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 12, fontWeight: 700, color: 'var(--green)', background: 'rgba(45,214,122,0.08)', borderRadius: 6, padding: '3px 9px' }}>Free</span>
          <span className="btn btn-primary" style={{ padding: '6px 16px', fontSize: 12, borderRadius: 7 }}>
            {isLocked && FANTASY_ENABLED ? 'View' : 'Join'}
          </span>
        </div>
      </div>
    </Link>
  );
}


