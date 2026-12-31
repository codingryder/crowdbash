/** The fantasy league is hidden by default. Its code and data stay intact;
 *  set VITE_FANTASY_ENABLED=true (and FANTASY_ENABLED on the backend) to
 *  bring it back. */
export const FANTASY_ENABLED = import.meta.env.VITE_FANTASY_ENABLED === 'true';

export const REACTIONS = ['⚽', '🔥', '😱', '👏', '😂', '💔'] as const;

/** Mirrors POST_MATCH_GRACE in backend/app/services/watch_service.py */
export const POST_MATCH_GRACE_MS = 45 * 60 * 1000;
