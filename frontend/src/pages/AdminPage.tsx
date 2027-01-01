import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAdminStore, type AdminRoom } from '../store/adminStore';
import api from '../lib/api';
import axios from 'axios';

interface FeedbackRow {
  id: string;
  room_id: string | null;
  user_id: string | null;
  username: string | null;
  contact: string | null;
  sport: string;
  category: string;
  severity: string | null;
  nps: number | null;
  message: string;
  answers: Record<string, unknown> | null;
  created_at: string | null;
}

interface AvailableMatch {
  match_id: string;
  match_name: string;
  sport: 'cricket' | 'football';
  league: string;
  match_format: string;
  venue: string;
  match_date: string;
  status: string;
  team1: { name: string; score: string };
  team2: { name: string; score: string };
  match_status_text: string;
}

export function AdminPage() {
  const {
    isLoggedIn, login, logout, rooms, loading,
    fetchRooms, createRoom, updateStatus, deleteRoom,
    broadcastRecipients, broadcastRoomInvite,
  } = useAdminStore();
  const [tab, setTab] = useState<'rooms' | 'create' | 'feedback'>('rooms');

  // Feedback tab state
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [feedbackErr, setFeedbackErr] = useState('');
  const [feedbackSportFilter, setFeedbackSportFilter] = useState<string>('');
  const [feedbackCategoryFilter, setFeedbackCategoryFilter] = useState<string>('');

  const [broadcastRoom, setBroadcastRoom] = useState<AdminRoom | null>(null);

  // Login form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  // Room filters
  const [filterStatus, setFilterStatus] = useState('');

  // Create room — match selector
  const [availableMatches, setAvailableMatches] = useState<AvailableMatch[]>([]);
  const [matchesLoading, setMatchesLoading] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState<AvailableMatch | null>(null);
  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState('');
  const [sportFilter, setSportFilter] = useState<'all' | 'cricket' | 'football'>('all');

  useEffect(() => {
    if (isLoggedIn) fetchRooms(undefined, filterStatus || undefined);
  }, [isLoggedIn, filterStatus, fetchRooms]);

  // Fetch available matches when Create Room tab is opened
  useEffect(() => {
    if (tab === 'create' && availableMatches.length === 0) {
      fetchAvailableMatches();
    }
  }, [tab]);

  // Fetch feedback when the Feedback tab is opened or filters change
  useEffect(() => {
    if (!isLoggedIn || tab !== 'feedback') return;
    fetchFeedback();
  }, [isLoggedIn, tab, feedbackSportFilter, feedbackCategoryFilter]);

  async function fetchFeedback() {
    setFeedbackLoading(true);
    setFeedbackErr('');
    try {
      const token = localStorage.getItem('crowdbash_admin_token');
      const params = new URLSearchParams();
      if (feedbackSportFilter) params.set('sport', feedbackSportFilter);
      if (feedbackCategoryFilter) params.set('category', feedbackCategoryFilter);
      params.set('limit', '500');
      const base = import.meta.env.VITE_API_URL || 'http://localhost:8000';
      const { data } = await axios.get<FeedbackRow[]>(`${base}/api/feedback?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        timeout: 30000,
      });
      setFeedback(data);
    } catch (e: unknown) {
      const err = e as { response?: { data?: { detail?: string }; status?: number } };
      setFeedbackErr(err?.response?.data?.detail || `Failed to load feedback (${err?.response?.status ?? 'network'})`);
      setFeedback([]);
    } finally {
      setFeedbackLoading(false);
    }
  }

  function exportFeedbackCsv() {
    if (!feedback.length) return;
    const headers = ['created_at', 'sport', 'category', 'severity', 'nps', 'username', 'contact', 'room_id', 'message', 'answers'];
    const escape = (v: unknown): string => {
      const s = v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v);
      if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };
    const rows = feedback.map((f) => [
      f.created_at, f.sport, f.category, f.severity, f.nps, f.username, f.contact, f.room_id, f.message, f.answers,
    ].map(escape).join(','));
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crowdbash-feedback-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const fetchAvailableMatches = async () => {
    setMatchesLoading(true);
    try {
      const { data } = await api.get('/api/matches/live');
      const all = [...(data.live || []), ...(data.upcoming || [])];
      setAvailableMatches(all);
    } catch {
      // ignore
    } finally {
      setMatchesLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError('');
    const ok = await login(username, password);
    if (!ok) setLoginError('Invalid credentials');
    setLoginLoading(false);
  };

  const handleCreateRoom = async () => {
    if (!selectedMatch) return;
    setCreating(true);
    setCreateMsg('');
    const result = await createRoom({
      sport: selectedMatch.sport,
      match_name: selectedMatch.match_name,
      match_format: selectedMatch.match_format,
      venue: selectedMatch.venue,
      league: selectedMatch.league,
      season: '2026',
      match_date: selectedMatch.match_date || undefined,
      match_id: selectedMatch.match_id || undefined,
    });
    if (result) {
      setCreateMsg(`Room created: ${result.match_name}`);
      setSelectedMatch(null);
      setTab('rooms');
    } else {
      const err = useAdminStore.getState().createRoomError;
      setCreateMsg(err ? `Failed to create room: ${err}` : 'Failed to create room');
    }
    setCreating(false);
  };

  const filteredAvailable = sportFilter === 'all'
    ? availableMatches
    : availableMatches.filter(m => m.sport === sportFilter);

  const liveAvailable = filteredAvailable.filter(m => m.status === 'live');
  const upcomingAvailable = filteredAvailable.filter(m => m.status === 'upcoming' || m.status === 'pre');

  // ─── NOT LOGGED IN ───
  if (!isLoggedIn) {
    return (
      <div style={{ paddingTop: 60, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <form onSubmit={handleLogin} style={{ width: '100%', maxWidth: 380, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '24px 20px' }} className="md:!p-9">
          <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 24, fontWeight: 900, marginBottom: 6 }}>Admin Panel</div>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 28 }}>Login to manage rooms and matches</div>
          {loginError && <div style={{ background: 'rgba(240,82,82,0.1)', border: '1px solid rgba(240,82,82,0.3)', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: 'var(--red)', marginBottom: 16 }}>{loginError}</div>}
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text2)', marginBottom: 6 }}>Username</label>
          <input value={username} onChange={e => setUsername(e.target.value)} style={{ width: '100%', background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '10px 14px', fontSize: 14, color: 'var(--text)', marginBottom: 16, outline: 'none', boxSizing: 'border-box' }} />
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text2)', marginBottom: 6 }}>Password</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} style={{ width: '100%', background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '10px 14px', fontSize: 14, color: 'var(--text)', marginBottom: 24, outline: 'none', boxSizing: 'border-box' }} />
          <button type="submit" disabled={loginLoading} className="btn btn-primary" style={{ width: '100%', padding: '12px 0', fontSize: 14, fontWeight: 700 }}>
            {loginLoading ? 'Logging in...' : 'Login'}
          </button>
        </form>
      </div>
    );
  }

  // ─── LOGGED IN ───
  return (
    <div style={{ paddingTop: 60, minHeight: '100vh' }}>
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '32px 24px' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
          <div>
            <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 28, fontWeight: 900 }}>Admin Panel</div>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>Manage game rooms</div>
          </div>
          <button onClick={logout} style={{ background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '8px 18px', fontSize: 13, fontWeight: 600, color: 'var(--muted)', cursor: 'pointer' }}>
            Logout
          </button>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 4, background: 'var(--surface)', borderRadius: 'var(--radius-sm)', padding: 4, marginBottom: 24 }}>
          {(['rooms', 'create', 'feedback'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              flex: 1, padding: '10px 0', fontSize: 13, fontWeight: 700, fontFamily: "'Cabinet Grotesk', sans-serif",
              background: tab === t ? 'var(--surface3)' : 'transparent',
              color: tab === t ? 'var(--text)' : 'var(--muted)',
              border: 'none', borderRadius: 7, cursor: 'pointer',
            }}>
              {t === 'rooms' ? 'All Rooms' : t === 'create' ? 'Create Room' : 'Feedback'}
            </button>
          ))}
        </div>

        {/* Success/error msg */}
        {createMsg && (
          <div style={{ background: createMsg.includes('Failed') ? 'rgba(240,82,82,0.1)' : 'rgba(45,214,122,0.1)', border: '1px solid ' + (createMsg.includes('Failed') ? 'rgba(240,82,82,0.3)' : 'rgba(45,214,122,0.3)'), borderRadius: 8, padding: '10px 14px', fontSize: 13, color: createMsg.includes('Failed') ? 'var(--red)' : 'var(--green)', marginBottom: 16 }}>
            {createMsg}
          </div>
        )}

        {/* ═══ TAB: ALL ROOMS ═══ */}
        {tab === 'rooms' && (
          <div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
              {['', 'open', 'locked', 'closed'].map(s => (
                <button key={s} onClick={() => setFilterStatus(s)} style={{
                  padding: '6px 16px', fontSize: 12, fontWeight: 600, borderRadius: 20,
                  background: filterStatus === s ? 'var(--surface3)' : 'var(--surface2)',
                  color: filterStatus === s ? 'var(--text)' : 'var(--muted)',
                  border: '1px solid ' + (filterStatus === s ? 'var(--border2)' : 'var(--border)'), cursor: 'pointer',
                }}>
                  {s || 'All Status'}
                </button>
              ))}
              {rooms.some(r => r.sport === 'cricket') && (
                <button
                  onClick={async () => {
                    const count = rooms.filter(r => r.sport === 'cricket').length;
                    if (!confirm(`Delete all ${count} admin-created cricket room(s)? User-created topic rooms are safe.`)) return;
                    try {
                      const token = localStorage.getItem('crowdbash_admin_token');
                      const base = import.meta.env.VITE_API_URL || '';
                      const res = await axios.post<{ deleted: number }>(
                        `${base}/api/admin/rooms/bulk-delete`,
                        { sport: 'cricket' },
                        { headers: { Authorization: `Bearer ${token}` } },
                      );
                      setCreateMsg(`Purged ${res.data?.deleted ?? '?'} admin cricket rooms.`);
                      await fetchRooms(undefined, filterStatus || undefined);
                    } catch (e) {
                      const detail = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
                      setCreateMsg(`Purge failed: ${detail || 'unknown error'}`);
                    }
                  }}
                  style={{ marginLeft: 'auto', padding: '6px 16px', fontSize: 12, fontWeight: 700, borderRadius: 20, background: 'rgba(240,82,82,0.08)', color: 'var(--red)', border: '1px solid rgba(240,82,82,0.3)', cursor: 'pointer' }}
                  title="One-shot cleanup of fantasy-era admin-created cricket rooms."
                >
                  Purge admin cricket rooms
                </button>
              )}
            </div>

            {loading ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>Loading rooms...</div>
            ) : rooms.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center' }}>
                <div className="text-3xl mb-3">📋</div>
                <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 16, fontWeight: 800, marginBottom: 4 }}>No rooms yet</div>
                <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16 }}>Go to "Create Room" to seed a football watchalong. User-created topic rooms will show up here too.</div>
                <button onClick={() => setTab('create')} className="btn btn-primary" style={{ padding: '8px 20px', fontSize: 13 }}>
                  Create Watchalong
                </button>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)' }}>
                      {['Room', 'Type', 'When', 'Status', 'Here', 'Actions'].map(h => (
                        <th key={h} style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700, color: 'var(--muted)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '1px' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rooms.map(r => {
                      const isTopic = r.room_type === 'topic';
                      const title = isTopic ? (r.topic || 'Live room') : r.match_name;
                      return (
                      <tr key={r.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '12px', fontWeight: 600, maxWidth: 260 }}>
                          <Link to={`/room/${r.id}`} className="no-underline" style={{ color: 'var(--text)' }}>{title}</Link>
                          {!isTopic && r.league && (
                            <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 500, marginTop: 2 }}>{r.league}</div>
                          )}
                        </td>
                        <td style={{ padding: '12px' }}>
                          {isTopic ? (
                            <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 4, background: 'rgba(139,92,246,0.1)', color: '#a78bfa' }}>
                              Topic
                            </span>
                          ) : (
                            <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 4, background: r.sport === 'cricket' ? 'rgba(245,158,11,0.08)' : 'rgba(59,130,246,0.08)', color: r.sport === 'cricket' ? 'var(--amber)' : 'var(--blue)' }}>
                              {r.sport === 'cricket' ? '🏏' : '⚽'} Watchalong
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '12px', color: 'var(--muted)', fontSize: 12 }}>{r.match_date ? new Date(r.match_date).toLocaleString() : '—'}</td>
                        <td style={{ padding: '12px' }}><StatusBadge status={r.status} /></td>
                        <td style={{ padding: '12px', color: 'var(--text2)' }}>{r.fan_count}</td>
                        <td style={{ padding: '12px' }}>
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            <Link to={`/room/${r.id}`} style={{ padding: '4px 10px', fontSize: 11, fontWeight: 700, borderRadius: 6, background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', border: '1px solid rgba(59,130,246,0.3)', cursor: 'pointer', textDecoration: 'none' }}>
                              View
                            </Link>
                            {r.status === 'open' && (
                              <button onClick={() => updateStatus(r.id, 'locked')} style={{ padding: '4px 10px', fontSize: 11, fontWeight: 700, borderRadius: 6, background: 'rgba(245,158,11,0.1)', color: 'var(--amber)', border: '1px solid rgba(245,158,11,0.3)', cursor: 'pointer' }}>
                                Lock
                              </button>
                            )}
                            {r.status === 'locked' && (
                              <button onClick={() => updateStatus(r.id, 'closed')} style={{ padding: '4px 10px', fontSize: 11, fontWeight: 700, borderRadius: 6, background: 'rgba(139,92,246,0.1)', color: 'var(--purple)', border: '1px solid rgba(139,92,246,0.3)', cursor: 'pointer' }}>
                                Close
                              </button>
                            )}
                            {(r.status === 'closed' || r.status === 'completed') && (
                              <button onClick={() => updateStatus(r.id, 'open')} style={{ padding: '4px 10px', fontSize: 11, fontWeight: 700, borderRadius: 6, background: 'var(--surface2)', color: 'var(--muted)', border: '1px solid var(--border)', cursor: 'pointer' }}>
                                Reopen
                              </button>
                            )}
                            {!isTopic && (
                              <button
                                onClick={() => setBroadcastRoom(r)}
                                title="Email all users with verified emails about this room"
                                style={{ padding: '4px 10px', fontSize: 11, fontWeight: 700, borderRadius: 6, background: 'rgba(59,130,246,0.08)', color: 'var(--blue)', border: '1px solid rgba(59,130,246,0.25)', cursor: 'pointer' }}
                              >
                                📧 Email users
                              </button>
                            )}
                            <button onClick={() => { if (confirm(`Delete "${title}"?`)) deleteRoom(r.id); }} style={{ padding: '4px 10px', fontSize: 11, fontWeight: 700, borderRadius: 6, background: 'rgba(240,82,82,0.08)', color: 'var(--red)', border: '1px solid rgba(240,82,82,0.2)', cursor: 'pointer' }}>
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div style={{ marginTop: 12, fontSize: 12, color: 'var(--muted)' }}>
                  {rooms.length} room{rooms.length !== 1 ? 's' : ''} total
                </div>
              </div>
            )}
          </div>
        )}

        {/* ═══ TAB: CREATE ROOM ═══ */}
        {tab === 'create' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 18, fontWeight: 800 }}>
                Select a match to create a room
              </div>
              <button onClick={fetchAvailableMatches} disabled={matchesLoading} style={{ padding: '6px 16px', fontSize: 12, fontWeight: 600, borderRadius: 7, background: 'var(--surface2)', color: 'var(--text2)', border: '1px solid var(--border)', cursor: 'pointer' }}>
                {matchesLoading ? 'Loading...' : 'Refresh'}
              </button>
            </div>

            {/* Sport filter */}
            <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
              {(['all', 'cricket', 'football'] as const).map(s => (
                <button key={s} onClick={() => setSportFilter(s)} style={{
                  padding: '6px 16px', fontSize: 12, fontWeight: 600, borderRadius: 20,
                  background: sportFilter === s ? 'var(--green)' : 'var(--surface2)',
                  color: sportFilter === s ? '#071a0e' : 'var(--text2)',
                  border: '1px solid ' + (sportFilter === s ? 'var(--green)' : 'var(--border)'), cursor: 'pointer',
                }}>
                  {s === 'all' ? 'All' : s === 'cricket' ? '🏏 Cricket' : '⚽ Football'}
                </button>
              ))}
            </div>

            {matchesLoading && (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>Loading matches from APIs...</div>
            )}

            {!matchesLoading && filteredAvailable.length === 0 && (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>
                No matches available right now. Try refreshing or check back during match hours.
              </div>
            )}

            {/* Live matches */}
            {!matchesLoading && liveAvailable.length > 0 && (
              <>
                <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 11, fontWeight: 700, letterSpacing: '2px', color: 'var(--muted)', marginBottom: 10 }}>
                  <span style={{ color: '#ef4444' }}>●</span> LIVE MATCHES
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 10, marginBottom: 24 }}>
                  {liveAvailable.map(m => (
                    <MatchSelectCard
                      key={m.match_id}
                      match={m}
                      selected={selectedMatch?.match_id === m.match_id}
                      onSelect={() => setSelectedMatch(selectedMatch?.match_id === m.match_id ? null : m)}
                    />
                  ))}
                </div>
              </>
            )}

            {/* Upcoming matches */}
            {!matchesLoading && upcomingAvailable.length > 0 && (
              <>
                <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 11, fontWeight: 700, letterSpacing: '2px', color: 'var(--muted)', marginBottom: 10 }}>UPCOMING MATCHES</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 10, marginBottom: 24 }}>
                  {upcomingAvailable.map(m => (
                    <MatchSelectCard
                      key={m.match_id}
                      match={m}
                      selected={selectedMatch?.match_id === m.match_id}
                      onSelect={() => setSelectedMatch(selectedMatch?.match_id === m.match_id ? null : m)}
                    />
                  ))}
                </div>
              </>
            )}

            {/* Confirm creation */}
            {selectedMatch && (
              <div style={{
                position: 'sticky', bottom: 0, left: 0, right: 0,
                background: 'var(--bg)', borderTop: '1px solid var(--border)',
                padding: '16px 0', marginTop: 8,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 15, fontWeight: 800 }}>
                      {selectedMatch.match_name}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {selectedMatch.league} · {selectedMatch.match_format} · {selectedMatch.match_date ? new Date(selectedMatch.match_date).toLocaleString() : 'TBD'}
                    </div>
                  </div>
                  <button onClick={() => setSelectedMatch(null)} style={{ padding: '8px 16px', fontSize: 12, fontWeight: 600, borderRadius: 7, background: 'var(--surface2)', color: 'var(--muted)', border: '1px solid var(--border)', cursor: 'pointer' }}>
                    Cancel
                  </button>
                  <button onClick={handleCreateRoom} disabled={creating} className="btn btn-primary" style={{ padding: '10px 28px', fontSize: 14, fontWeight: 700 }}>
                    {creating ? 'Creating...' : 'Create Room'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ═══ TAB: FEEDBACK ═══ */}
        {tab === 'feedback' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 18, fontWeight: 800 }}>
                  User feedback ({feedback.length})
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                  Submissions from in-room cricket Feedback tab and the /feedback page. Most recent first.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select value={feedbackSportFilter} onChange={(e) => setFeedbackSportFilter(e.target.value)} style={{ ...fieldStyle, width: 'auto', padding: '6px 10px' }}>
                  <option value="">All sports</option>
                  <option value="cricket">Cricket</option>
                  <option value="football">Football</option>
                </select>
                <select value={feedbackCategoryFilter} onChange={(e) => setFeedbackCategoryFilter(e.target.value)} style={{ ...fieldStyle, width: 'auto', padding: '6px 10px' }}>
                  <option value="">All categories</option>
                  <option value="general">General</option>
                  <option value="joining">Joining</option>
                  <option value="team_building">Team building</option>
                  <option value="power_allocation">Power allocation</option>
                  <option value="edit_window">Edit window</option>
                  <option value="scorecard">Scorecard</option>
                  <option value="playing_xi">Playing XI</option>
                  <option value="quiz">Quiz</option>
                  <option value="leaderboard">Leaderboard</option>
                  <option value="chat">Chat</option>
                  <option value="rewards">Rewards</option>
                  <option value="performance">Performance</option>
                  <option value="bug">Bug</option>
                </select>
                <button onClick={fetchFeedback} disabled={feedbackLoading} style={{ padding: '6px 14px', fontSize: 12, fontWeight: 600, borderRadius: 7, background: 'var(--surface2)', color: 'var(--text2)', border: '1px solid var(--border)', cursor: 'pointer' }}>
                  {feedbackLoading ? 'Loading…' : 'Refresh'}
                </button>
                <button onClick={exportFeedbackCsv} disabled={!feedback.length} style={{ padding: '6px 14px', fontSize: 12, fontWeight: 700, borderRadius: 7, background: 'var(--green)', color: '#071a0e', border: 'none', cursor: feedback.length ? 'pointer' : 'not-allowed', opacity: feedback.length ? 1 : 0.5 }}>
                  Export CSV
                </button>
              </div>
            </div>

            {feedbackErr && (
              <div style={{ background: 'rgba(240,82,82,0.1)', border: '1px solid rgba(240,82,82,0.3)', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: 'var(--red)', marginBottom: 16 }}>
                {feedbackErr}
              </div>
            )}

            {feedbackLoading && feedback.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 60, color: 'var(--muted)', fontSize: 13 }}>Loading feedback…</div>
            ) : !feedback.length ? (
              <div style={{ textAlign: 'center', padding: 60, color: 'var(--muted)', fontSize: 13 }}>
                No feedback yet. Submissions will appear here as users send them.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {feedback.map((f) => (
                  <FeedbackCard key={f.id} item={f} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {broadcastRoom && (
        <BroadcastModal
          room={broadcastRoom}
          onClose={() => setBroadcastRoom(null)}
          getRecipientCount={broadcastRecipients}
          send={broadcastRoomInvite}
        />
      )}
    </div>
  );
}

const fieldStyle: React.CSSProperties = {
  width: '100%',
  background: 'var(--surface2)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius-sm)',
  padding: '10px 12px',
  fontSize: 13,
  color: 'var(--text)',
  outline: 'none',
  boxSizing: 'border-box',
  fontFamily: 'inherit',
};

function FeedbackCard({ item }: { item: FeedbackRow }) {
  const ratings = (item.answers && typeof item.answers === 'object' && 'ratings' in item.answers
    ? (item.answers as { ratings?: Record<string, number> }).ratings
    : undefined) ?? {};
  const topAdd = item.answers && (item.answers as { top_feature_to_add?: string }).top_feature_to_add;
  const topRemove = item.answers && (item.answers as { top_thing_to_remove?: string }).top_thing_to_remove;
  const ctx = item.answers && (item.answers as { context?: string }).context;
  const when = item.created_at ? new Date(item.created_at).toLocaleString() : '—';

  const sevColor =
    item.severity === 'critical' ? 'var(--red)' :
    item.severity === 'high' ? 'var(--amber)' :
    item.severity === 'medium' ? 'var(--blue)' :
    'var(--muted)';

  const npsColor =
    item.nps == null ? 'var(--muted)' :
    item.nps <= 6 ? 'var(--red)' :
    item.nps <= 8 ? 'var(--amber)' :
    'var(--green)';

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: 'var(--surface2)', color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {item.category.replace(/_/g, ' ')}
        </span>
        <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: 'rgba(45,214,122,0.1)', color: 'var(--green)', textTransform: 'uppercase' }}>
          {item.sport}
        </span>
        {ctx && (
          <span style={{ fontSize: 10, fontWeight: 600, padding: '3px 8px', borderRadius: 999, background: 'var(--surface2)', color: 'var(--muted)' }}>
            {ctx === 'site' ? '/feedback page' : 'in-room tab'}
          </span>
        )}
        {item.severity && (
          <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: 'var(--surface2)', color: sevColor, textTransform: 'uppercase' }}>
            {item.severity}
          </span>
        )}
        {item.nps != null && (
          <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: 'var(--surface2)', color: npsColor }}>
            NPS {item.nps}
          </span>
        )}
        <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--muted)' }}>{when}</span>
      </div>

      <div style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
        {item.message}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 10, fontSize: 11, color: 'var(--muted)' }}>
        <span>👤 {item.username || 'Anonymous'}</span>
        {item.contact && <span>✉️ {item.contact}</span>}
        {item.room_id && (
          <Link to={`/room/${item.room_id}`} style={{ color: 'var(--green)', textDecoration: 'none' }}>
            ↗ Open room
          </Link>
        )}
        <span style={{ fontFamily: 'monospace', color: 'var(--faint)' }}>{item.id.slice(0, 8)}</span>
      </div>

      {(Object.keys(ratings).length > 0 || topAdd || topRemove) && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px dashed var(--border)' }}>
          {Object.keys(ratings).length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
              {Object.entries(ratings).map(([k, v]) => (
                <span key={k} style={{ fontSize: 11, padding: '3px 8px', borderRadius: 6, background: 'var(--surface2)', color: 'var(--text2)' }}>
                  {k.replace(/^rate_/, '').replace(/_/g, ' ')}: <strong style={{ color: 'var(--amber)' }}>{v}/5</strong>
                </span>
              ))}
            </div>
          )}
          {topAdd && (
            <div style={{ fontSize: 12, color: 'var(--text2)' }}>
              <strong style={{ color: 'var(--green)' }}>+ Add:</strong> {topAdd}
            </div>
          )}
          {topRemove && (
            <div style={{ fontSize: 12, color: 'var(--text2)' }}>
              <strong style={{ color: 'var(--red)' }}>− Remove:</strong> {topRemove}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CustomField({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'block' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', marginBottom: 6, fontFamily: "'Cabinet Grotesk', sans-serif", letterSpacing: '0.5px' }}>{label.toUpperCase()}</div>
      {children}
      {hint && <div style={{ fontSize: 10, color: 'var(--faint)', marginTop: 4, lineHeight: 1.4 }}>{hint}</div>}
    </label>
  );
}


/* ─── Match Select Card ─── */
function MatchSelectCard({ match, selected, onSelect }: { match: AvailableMatch; selected: boolean; onSelect: () => void }) {
  const t1 = match.team1?.name || 'TBD';
  const t2 = match.team2?.name || 'TBD';
  const isLive = match.status === 'live';
  const isCricket = match.sport === 'cricket';

  return (
    <div
      onClick={onSelect}
      className="cursor-pointer transition-all"
      style={{
        background: selected ? 'rgba(45,214,122,0.06)' : 'var(--surface)',
        border: selected ? '2px solid var(--green)' : '1px solid var(--border)',
        borderRadius: 12,
        padding: '14px 16px',
      }}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          {isLive ? (
            <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 4, background: 'rgba(240,82,82,0.1)', color: 'var(--red)', border: '1px solid rgba(240,82,82,0.3)' }}>● LIVE</span>
          ) : (
            <span style={{ fontSize: 10, color: 'var(--amber)', fontWeight: 600 }}>
              {match.match_date ? new Date(match.match_date).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'TBD'}
            </span>
          )}
        </div>
        <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 4, color: isCricket ? 'var(--amber)' : 'var(--blue)', background: isCricket ? 'rgba(245,158,11,0.08)' : 'rgba(59,130,246,0.08)' }}>
          {isCricket ? '🏏' : '⚽'} {(match.match_format || '').slice(0, 14)}
        </span>
      </div>

      <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 15, fontWeight: 800, marginBottom: 2 }}>
        {t1} <span style={{ color: 'var(--faint)', fontWeight: 400, fontSize: 12 }}>vs</span> {t2}
      </div>

      <div style={{ fontSize: 11, color: 'var(--muted)' }}>
        {match.league || ''}
      </div>

      {isLive && match.team1?.score && (
        <div style={{ fontSize: 11, color: 'var(--green)', marginTop: 4, fontWeight: 600 }}>
          {match.team1.score} — {match.team2?.score || ''}
        </div>
      )}

      {selected && (
        <div style={{ marginTop: 8, fontSize: 11, fontWeight: 700, color: 'var(--green)' }}>
          ✓ Selected — click "Create Room" below
        </div>
      )}
    </div>
  );
}



function BroadcastModal({
  room, onClose, getRecipientCount, send,
}: {
  room: AdminRoom;
  onClose: () => void;
  getRecipientCount: () => Promise<number | null>;
  send: (
    roomId: string,
    body: { subject?: string; intro?: string; test_email?: string },
  ) => Promise<{
    sent: number;
    failed: number;
    total: number;
    test?: boolean;
    error?: string;
    failures?: { email: string; error: string }[];
  } | null>;
}) {
  const [subject, setSubject] = useState(`Join the ${room.match_name} room on Crowdbash`);
  const [intro, setIntro] = useState(
    "Today's match is starting soon — drop into the room, pick your XI, and play live."
  );
  const [testEmail, setTestEmail] = useState('');
  const [recipientCount, setRecipientCount] = useState<number | null>(null);
  const [busy, setBusy] = useState<'test' | 'all' | null>(null);
  const [result, setResult] = useState<string>('');
  const [failedList, setFailedList] = useState<{ email: string; error: string }[]>([]);

  useEffect(() => {
    let alive = true;
    getRecipientCount().then(c => { if (alive) setRecipientCount(c); });
    return () => { alive = false; };
  }, [getRecipientCount]);

  const sendTest = async () => {
    if (!testEmail.trim()) return;
    setBusy('test');
    setResult('');
    setFailedList([]);
    const r = await send(room.id, { subject, intro, test_email: testEmail.trim() });
    setBusy(null);
    if (!r) setResult('Request failed.');
    else if (r.failed > 0) setResult(`Test send failed${r.error ? `: ${r.error}` : ''}.`);
    else setResult(`Test email sent to ${testEmail.trim()}.`);
  };

  const sendAll = async () => {
    if (recipientCount === null) return;
    if (!confirm(`Send this email to ${recipientCount} user${recipientCount === 1 ? '' : 's'}?`)) return;
    setBusy('all');
    setResult('');
    setFailedList([]);
    const r = await send(room.id, { subject, intro });
    setBusy(null);
    if (!r) setResult('Broadcast failed.');
    else {
      setResult(`Sent ${r.sent} of ${r.total} (${r.failed} failed).`);
      setFailedList(r.failures || []);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 100, padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 520, background: 'var(--surface)',
          border: '1px solid var(--border)', borderRadius: 12,
          padding: 24, maxHeight: '90vh', overflowY: 'auto',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <div style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 18, fontWeight: 800 }}>Email users</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{room.match_name}</div>
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--muted)', fontSize: 22, cursor: 'pointer', lineHeight: 1 }}>×</button>
        </div>

        <CustomField label="Subject">
          <input value={subject} onChange={e => setSubject(e.target.value)} style={fieldStyle} />
        </CustomField>
        <div style={{ height: 12 }} />
        <CustomField label="Message" hint="Plain text. Newlines become line breaks.">
          <textarea
            value={intro}
            onChange={e => setIntro(e.target.value)}
            rows={4}
            style={{ ...fieldStyle, resize: 'vertical', fontFamily: 'inherit' }}
          />
        </CustomField>

        <div style={{ height: 16 }} />
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16 }}>
          <CustomField label="Test email (optional)" hint="Send a single preview to this address before broadcasting.">
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="email"
                value={testEmail}
                onChange={e => setTestEmail(e.target.value)}
                placeholder="you@example.com"
                style={fieldStyle}
              />
              <button
                disabled={busy !== null || !testEmail.trim()}
                onClick={sendTest}
                style={{ padding: '0 16px', fontSize: 13, fontWeight: 700, borderRadius: 7, background: 'var(--surface2)', color: 'var(--text)', border: '1px solid var(--border)', cursor: busy ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap', opacity: busy === 'test' ? 0.5 : 1 }}
              >
                {busy === 'test' ? 'Sending…' : 'Send test'}
              </button>
            </div>
          </CustomField>
        </div>

        {result && (
          <div style={{ marginTop: 16, fontSize: 13, color: result.includes('failed') || result.includes('Failed') ? 'var(--red)' : 'var(--green)' }}>
            {result}
          </div>
        )}
        {failedList.length > 0 && (
          <details style={{ marginTop: 8, fontSize: 12, color: 'var(--muted)' }}>
            <summary style={{ cursor: 'pointer', color: 'var(--text2)' }}>
              Show {failedList.length} failed address{failedList.length === 1 ? '' : 'es'}
            </summary>
            <ul style={{ margin: '8px 0 0 0', paddingLeft: 20, lineHeight: 1.5 }}>
              {failedList.map((f, i) => (
                <li key={i}>
                  <span style={{ color: 'var(--text2)' }}>{f.email}</span>
                  <span style={{ color: 'var(--faint)' }}> — {f.error}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

        <div style={{ marginTop: 24, display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            style={{ padding: '10px 18px', fontSize: 13, fontWeight: 600, borderRadius: 7, background: 'var(--surface2)', color: 'var(--muted)', border: '1px solid var(--border)', cursor: 'pointer' }}
          >
            Cancel
          </button>
          <button
            disabled={busy !== null || recipientCount === null || recipientCount === 0}
            onClick={sendAll}
            className="btn btn-primary"
            style={{ padding: '10px 22px', fontSize: 14, fontWeight: 700 }}
          >
            {busy === 'all'
              ? 'Sending…'
              : recipientCount === null
                ? 'Loading…'
                : `Send to ${recipientCount} user${recipientCount === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  );
}


/* ─── Helpers ─── */
function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, { bg: string; color: string; border: string }> = {
    open: { bg: 'rgba(45,214,122,0.1)', color: 'var(--green)', border: 'rgba(45,214,122,0.3)' },
    locked: { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)', border: 'rgba(245,158,11,0.3)' },
    closed: { bg: 'rgba(139,92,246,0.1)', color: 'var(--purple)', border: 'rgba(139,92,246,0.3)' },
  };
  const c = colors[status] || colors.open;
  return (
    <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 5, background: c.bg, color: c.color, border: `1px solid ${c.border}`, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
      {status === 'locked' && '🔒 '}{status}
    </span>
  );
}
