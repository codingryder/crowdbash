import type { Room } from '../../types';
import { cricketAbbr, formatMatchDate, splitTeams, teamAbbr } from '../../types';

const FONT = "'Cabinet Grotesk', sans-serif";

interface GoalEvent { minute?: number; player?: string; team?: 'home' | 'away'; is_goal?: boolean; is_own_goal?: boolean }

/* The scorecard has a few shapes depending on the data source, so it's read
   loosely here, the same way CrowdbashRoomPage does. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function ScoreStrip({ room, score }: { room: Room; score: any }) {
  const football = room.sport === 'football';
  const live = room.status === 'locked';
  const [t1, t2] = splitTeams(room.match_name);
  const abbr = football ? teamAbbr : cricketAbbr;

  const s1 = football ? score?.home?.goals : score?.team1?.score;
  const s2 = football ? score?.away?.goals : score?.team2?.score;
  const started = live || room.status === 'closed';
  const goals: GoalEvent[] = football ? (score?.events ?? []).filter((e: GoalEvent) => e.is_goal) : [];

  const middle = room.status === 'closed'
    ? 'Full time'
    : live
      ? football
        ? (score?.minute > 0 ? `${score.minute}'` : 'Live')
        : (score?.team2?.overs || score?.team1?.overs ? `${score.team2?.overs || score.team1.overs} ov` : 'Live')
      : formatMatchDate(room.match_date);

  const team = (name: string, value: unknown, side: 'left' | 'right') => (
    <div className="flex items-center min-w-0" style={{ flex: 1, gap: 12, flexDirection: side === 'left' ? 'row' : 'row-reverse' }}>
      <div className="min-w-0" style={{ textAlign: side }}>
        <div style={{ fontFamily: FONT, fontSize: 20, fontWeight: 900 }}>{abbr(name)}</div>
        <div className="truncate" style={{ fontSize: 12, color: 'var(--text2)' }}>{name}</div>
      </div>
      {started && (
        <div style={{ fontFamily: FONT, fontSize: football ? 34 : 20, fontWeight: 900, marginLeft: side === 'left' ? 'auto' : 0, marginRight: side === 'right' ? 'auto' : 0, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
          {value !== undefined && value !== null && value !== '' ? String(value) : football ? '0' : '–'}
        </div>
      )}
    </div>
  );

  return (
    <div style={{ padding: '14px 16px', background: 'var(--bg2)' }}>
      <div className="flex items-center" style={{ gap: 14 }}>
        {team(t1, s1, 'left')}
        <div className="text-center shrink-0" style={{ fontSize: 12, fontWeight: 700, color: live ? 'var(--red)' : 'var(--text2)', maxWidth: 110 }}>{middle}</div>
        {team(t2, s2, 'right')}
      </div>
      {goals.length > 0 && (
        <div className="flex justify-between" style={{ marginTop: 10, fontSize: 12, color: 'var(--text2)', gap: 16 }}>
          {(['home', 'away'] as const).map((side) => (
            <div key={side} style={{ textAlign: side === 'home' ? 'left' : 'right', flex: 1 }}>
              {goals.filter((g) => g.team === side).map((g, i) => (
                <div key={i}>{g.player || 'Goal'} {g.minute ?? '?'}'{g.is_own_goal ? ' (OG)' : ''}</div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
