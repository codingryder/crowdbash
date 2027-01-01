"""
Rules shared by voice and chat: when a watchalong room is live, who hosts it,
who is on stage and who has been removed.

Stage roles and removals live in Redis (they only matter for one match) with
an in-process copy so chat doesn't need a Redis round-trip per message.
"""
import time
from datetime import datetime, timedelta, timezone

from app.core.config import settings
from app.core.redis import redis_delete, redis_get, redis_set
from app.models.room import Room
from app.models.user import User

# Keep the room going after full time: that's when people want to talk.
POST_MATCH_GRACE = timedelta(minutes=45)
STATE_TTL = 8 * 3600

_removed: dict[tuple[str, str], float] = {}


def is_room_live(room: Room) -> bool:
    if room.status in ("open", "locked"):
        return True
    done = room.completed_at
    if done is None:
        return False
    if done.tzinfo is None:
        done = done.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - done < POST_MATCH_GRACE


def is_host(user: User | None, room: Room | None = None) -> bool:
    if user is None or not user.email or not user.email_verified:
        return False
    # A topic room's creator hosts their own room, regardless of global config.
    if (
        room is not None
        and getattr(room, "room_type", "match") == "topic"
        and getattr(room, "created_by_user_id", None) == user.id
    ):
        return True
    hosts = {e.strip().lower() for e in settings.WATCH_HOST_EMAILS.split(",") if e.strip()}
    return user.email.lower() in hosts


def display_name(user: User) -> str:
    full = f"{user.first_name or ''} {user.last_name or ''}".strip()
    return (full or user.username)[:100]


async def is_removed(room_id: str, identity: str) -> bool:
    if _removed.get((room_id, identity), 0) > time.time():
        return True
    # Redis backs the cross-instance removal memory. If Upstash is flaky,
    # fall back to the in-process cache above rather than 500 the join.
    try:
        hit = await redis_get(f"watch:removed:{room_id}:{identity}")
    except Exception as e:
        print(f"watch: redis check for removed failed, skipping: {type(e).__name__}: {e}")
        return False
    if hit:
        _removed[(room_id, identity)] = time.time() + STATE_TTL
        return True
    return False


def is_removed_cached(room_id: str, identity: str) -> bool:
    return _removed.get((room_id, identity), 0) > time.time()


async def mark_removed(room_id: str, identity: str) -> None:
    _removed[(room_id, identity)] = time.time() + STATE_TTL
    await redis_set(f"watch:removed:{room_id}:{identity}", "1", ex=STATE_TTL)


async def is_speaker(room_id: str, identity: str) -> bool:
    # If Upstash is flaky, default to "not a speaker" — they join as a
    # listener and can raise a hand to come back up.
    try:
        return bool(await redis_get(f"watch:speaker:{room_id}:{identity}"))
    except Exception as e:
        print(f"watch: redis check for speaker failed, skipping: {type(e).__name__}: {e}")
        return False


async def mark_speaker(room_id: str, identity: str, on_stage: bool) -> None:
    """Remembered so a speaker who refreshes comes back on stage."""
    key = f"watch:speaker:{room_id}:{identity}"
    if on_stage:
        await redis_set(key, "1", ex=STATE_TTL)
    else:
        await redis_delete(key)
