import { Link } from 'react-router-dom';
import type { Room } from '../../types';
import { formatMatchDate, splitTeams } from '../../types';

export function WatchCard({ room }: { room: Room }) {
  const [t1, t2] = splitTeams(room.match_name);
  const live = room.status === 'locked';
  return (
    <Link
      to={`/room/${room.id}`}
      className="flex items-center no-underline"
      style={{ gap: 16, padding: '16px 18px', background: 'var(--surface)', borderRadius: 'var(--radius)' }}
    >
      <div className="flex-1 min-w-0">
        <div style={{ fontSize: 12, marginBottom: 6, color: live ? 'var(--red)' : 'var(--text2)', fontWeight: live ? 700 : 500 }}>
          {live ? 'Live now' : formatMatchDate(room.match_date)}{room.league ? `, ${room.league}` : ''}
        </div>
        <div className="truncate" style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 18, fontWeight: 800 }}>{t1}</div>
        <div className="truncate" style={{ fontFamily: "'Cabinet Grotesk', sans-serif", fontSize: 18, fontWeight: 800 }}>{t2}</div>
      </div>
      <span className={`btn shrink-0 ${live ? 'btn-primary' : 'btn-surface'}`} style={live ? undefined : { color: 'var(--text)' }}>
        {live ? 'Listen' : 'Open room'}
      </span>
    </Link>
  );
}
