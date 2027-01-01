from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.core.database import get_db
from app.core.security import get_current_user_id
from app.models.room import Room
from app.models.user import User
from app.services import moderation_service
from app.services.watch_service import is_room_live
from typing import Optional
import uuid

router = APIRouter()


def _room_to_dict(r: Room) -> dict:
    from app.api.routes.game import is_late_join_open, LATE_JOIN_ROOMS
    late_join = is_late_join_open(r)
    cfg = LATE_JOIN_ROOMS.get(str(r.id)) or {}
    progress = r.match_progress or {}

    # Late-join "remaining" countdown:
    # 1. If an admin player-edit window is driving the late-join state,
    #    use that wall-clock countdown (matches the banner timer).
    # 2. Else fall back to the sport-specific cap from LATE_JOIN_ROOMS
    #    (max_over for cricket, max_minute for football).
    # NOTE: edit_window_closes_at (reshuffle) is intentionally NOT a
    # late-join trigger — reshuffle is power-only by design.
    cfg_sport = (cfg.get("sport") or r.sport or "cricket").lower()
    overs_remaining = 0.0
    minutes_remaining = 0.0
    if late_join:
        from datetime import datetime as _dt, timezone as _tz
        pe_closes_at = getattr(r, "player_edit_window_closes_at", None)
        if pe_closes_at is not None:
            ca = pe_closes_at if pe_closes_at.tzinfo else pe_closes_at.replace(tzinfo=_tz.utc)
            now_ts = _dt.now(_tz.utc)
            if ca > now_ts:
                minutes_remaining = max((ca - now_ts).total_seconds() / 60.0, 0)
        if minutes_remaining == 0.0 and cfg:
            if cfg_sport == "football":
                minute = float(progress.get("minute", 0) or 0)
                minutes_remaining = max(float(cfg.get("max_minute", 0)) - minute, 0)
            else:
                over = float(progress.get("over", 0) or 0)
                overs_remaining = max(float(cfg.get("max_over", 0)) - over, 0)

    return {
        "id": str(r.id),
        "room_type": getattr(r, "room_type", "match"),
        "topic": getattr(r, "topic", None),
        "created_by_user_id": (
            str(r.created_by_user_id) if getattr(r, "created_by_user_id", None) else None
        ),
        "match_id": r.match_id,
        "match_name": r.match_name,
        "match_format": r.match_format,
        "venue": r.venue,
        "status": r.status,
        "current_over": float(r.current_over) if r.current_over else 0,
        "fan_count": r.fan_count,
        "sport": r.sport,
        "league": r.league,
        "season": r.season,
        "match_progress": r.match_progress or {},
        "match_date": r.match_date.isoformat() if r.match_date else None,
        "created_at": r.created_at.isoformat() if r.created_at else None,
        "completed_at": r.completed_at.isoformat() if r.completed_at else None,
        "late_join_open": late_join,
        "late_join_overs_remaining": round(overs_remaining, 1),
        "late_join_minutes_remaining": round(minutes_remaining, 1),
        "edit_window_closes_at": (
            r.edit_window_closes_at.isoformat()
            if getattr(r, "edit_window_closes_at", None) else None
        ),
        "player_edit_window_closes_at": (
            r.player_edit_window_closes_at.isoformat()
            if getattr(r, "player_edit_window_closes_at", None) else None
        ),
        "playing_xi_announced_at": (
            r.playing_xi_announced_at.isoformat()
            if getattr(r, "playing_xi_announced_at", None) else None
        ),
        "playing_xi": getattr(r, "playing_xi", None),
    }


# IMPORTANT: /leagues MUST be defined before /{room_id} to avoid path conflict
@router.get("/leagues")
async def list_leagues(db: AsyncSession = Depends(get_db)):
    """Get all leagues grouped by sport with room counts."""
    all_result = await db.execute(select(Room))
    rooms = all_result.scalars().all()

    leagues: dict = {}
    for r in rooms:
        sp = r.sport or "cricket"
        lg = r.league or "Other"
        key = f"{sp}:{lg}"
        if key not in leagues:
            leagues[key] = {
                "sport": sp,
                "league": lg,
                "total_rooms": 0,
                "live_rooms": 0,
                "upcoming_rooms": 0,
            }
        leagues[key]["total_rooms"] += 1
        if r.status == "live":
            leagues[key]["live_rooms"] += 1
        elif r.status == "upcoming":
            leagues[key]["upcoming_rooms"] += 1

    sorted_leagues = sorted(
        leagues.values(),
        key=lambda x: (-x["live_rooms"], -x["total_rooms"])
    )

    return sorted_leagues


@router.get("/")
async def list_rooms(
    sport: Optional[str] = Query(None, description="Filter by sport"),
    league: Optional[str] = Query(None, description="Filter by league name"),
    status: Optional[str] = Query(None, description="Filter by status"),
    admin_created: Optional[bool] = Query(None, description="Filter by admin-created rooms only"),
    room_type: Optional[str] = Query(None, description="'match' or 'topic'"),
    db: AsyncSession = Depends(get_db),
):
    """List rooms sorted by match_date (latest first)."""
    query = select(Room).order_by(Room.match_date.desc().nullslast(), Room.created_at.desc())
    if sport:
        query = query.where(Room.sport == sport)
    if league:
        query = query.where(Room.league == league)
    if status:
        query = query.where(Room.status == status)
    if admin_created is not None:
        query = query.where(Room.admin_created == admin_created)
    if room_type:
        query = query.where(Room.room_type == room_type)
    # Topic rooms are only visible once moderation approved them.
    query = query.where(
        (Room.room_type == "match") | (Room.moderation_status == "approved")
    )
    result = await db.execute(query)
    rooms = result.scalars().all()
    return [_room_to_dict(r) for r in rooms]


class TopicRoomCreate(BaseModel):
    topic: str = Field(..., min_length=1, max_length=200)


TOPIC_ROOMS_PER_HOUR = 3


@router.post("/topic")
async def create_topic_room(
    body: TopicRoomCreate,
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """
    Create a user-owned room on any topic. The caller becomes the host.
    Requires a verified email. Topic is moderated before the room goes live.
    """
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail="Sign in to start a room")
    if not user.email_verified:
        raise HTTPException(
            status_code=403,
            detail="Verify your email before starting a room",
        )

    # Rate limit: count the caller's rooms in the last hour against the DB.
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import func
    one_hour_ago = datetime.now(timezone.utc) - timedelta(hours=1)
    recent = (
        await db.execute(
            select(func.count(Room.id)).where(
                Room.created_by_user_id == user.id,
                Room.created_at >= one_hour_ago,
            )
        )
    ).scalar_one()
    if recent >= TOPIC_ROOMS_PER_HOUR:
        raise HTTPException(
            status_code=429,
            detail=f"You can start up to {TOPIC_ROOMS_PER_HOUR} rooms per hour. Try again later.",
        )

    result, normalized = await moderation_service.moderate_topic(body.topic)
    if not result.approved:
        raise HTTPException(status_code=400, detail=result.reason)

    room = Room(
        room_type="topic",
        topic=normalized,
        created_by_user_id=user.id,
        moderation_status="approved",
        status="locked",  # Topic rooms go live immediately.
        sport="other",
        admin_created=False,
    )
    db.add(room)
    await db.commit()
    await db.refresh(room)
    return _room_to_dict(room)


@router.get("/last-winner")
async def get_last_winner(db: AsyncSession = Depends(get_db)):
    """
    Public-facing teaser for the homepage banner. Returns the #1 finisher
    from the most recently completed admin-created room. We surface
    first_name (with last initial) rather than email, and gate on
    email_verified so spectator-only or unverified accounts don't end up
    in the banner.

    Returns 200 with `{"winner": null}` rather than 404 when nothing is
    eligible — the banner just hides itself.
    """
    from app.models.game import Game, PlayerWeightage
    from app.models.user import User
    from sqlalchemy import func as _func

    # Most recent completed room first.
    rooms_res = await db.execute(
        select(Room)
        .where(Room.status == "completed", Room.admin_created == True)  # noqa: E712
        .order_by(Room.completed_at.desc().nullslast(), Room.created_at.desc())
        .limit(5)  # Walk the last few in case the freshest has no eligible games yet.
    )
    rooms = rooms_res.scalars().all()
    if not rooms:
        return {"winner": None}

    selected_count_subq = (
        select(_func.count())
        .select_from(PlayerWeightage)
        .where(
            PlayerWeightage.game_id == Game.id,
            PlayerWeightage.selected == True,  # noqa: E712
        )
        .correlate(Game)
        .scalar_subquery()
    )

    for room in rooms:
        rows = (await db.execute(
            select(Game, User, selected_count_subq.label("sel"))
            .join(User, User.id == Game.user_id)
            .where(Game.room_id == room.id, Game.status == "active")
            .order_by(Game.total_points.desc().nullslast(), Game.created_at.asc())
        )).all()

        for game, user, sel in rows:
            if (sel or 0) < 11:
                continue
            if (game.total_points or 0) <= 0:
                continue
            display = (user.first_name or user.username or "A player").strip()
            if user.first_name and user.last_name:
                display = f"{user.first_name} {user.last_name[0]}."
            return {
                "winner": {
                    "display_name": display,
                    "points": int(game.total_points or 0),
                    "room_id": str(room.id),
                    "match_name": room.match_name,
                    "sport": room.sport,
                    "league": room.league,
                    "completed_at": room.completed_at.isoformat() if room.completed_at else None,
                }
            }

    return {"winner": None}


@router.get("/scorecard/{room_id}")
async def get_scorecard(room_id: str, db: AsyncSession = Depends(get_db)):
    """Get live scorecard for a room from the sport API."""
    from app.services.sport_service import get_adapter
    from app.core.redis import redis_get_json, redis_set_json
    try:
        rid = uuid.UUID(room_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Invalid room ID")
    result = await db.execute(select(Room).where(Room.id == rid))
    room = result.scalar_one_or_none()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    # Short-window response cache. The frontend polls this endpoint every
    # ~5-10s; without a cache, consecutive polls oscillate between the ESPN
    # rich-payload path and the football-adapter path (different shapes for
    # score / possession), causing the in-room score and possession bar to
    # flicker between two values every couple of seconds. Holding the
    # response steady for 20s eliminates that without meaningfully delaying
    # live updates (goals/cards refresh on the next window).
    cache_key = f"room:scorecard:v1:{room_id}"
    cached = await redis_get_json(cache_key)
    if cached is not None:
        return cached

    is_espn = bool(room.match_id and room.match_id.startswith("espn_"))
    espn_event_id = room.match_id.replace("espn_", "") if is_espn else ""

    try:
        # Football ESPN rooms: route through ESPN's rich scorecard endpoint
        # exclusively. Falling back to the football adapter caused a flicker:
        # the adapter has its own per-event ESPN score cache (45s) that can
        # disagree with the all_live cache (120s) for tens of seconds after
        # a goal — so consecutive polls oscillated between 0-0 (adapter) and
        # 0-1 (rich payload), and possession likewise flipped on/off.
        # If ESPN can't find the match, return null and let the frontend
        # show its empty state rather than mixing shapes.
        if is_espn and room.sport == "football":
            from app.api.routes.matches import _get_espn_scorecard
            scorecard = await _get_espn_scorecard("football", espn_event_id, room.match_name)
            payload = {"scorecard": scorecard} if scorecard else {"scorecard": None}
            # Cache even null responses briefly, so a transient ESPN miss
            # doesn't pummel the upstream during the recovery window.
            await redis_set_json(cache_key, payload, ex=20 if scorecard else 10)
            return payload

        adapter = get_adapter(room.sport)
        if hasattr(adapter, 'set_match_context'):
            adapter.set_match_context(room.match_name, room.league or '')
        match_data = await adapter.get_match_score(room.match_id)
        if match_data:
            normalized = adapter.normalize_score(match_data, room.match_name)
            payload = {"scorecard": normalized}
            await redis_set_json(cache_key, payload, ex=20)
            return payload

        # Cricket ESPN pre-match fallback (toss done but no innings yet):
        # build a stub scorecard with team names + status from scoreboard.
        if is_espn and room.sport == "cricket":
            from app.api.routes.matches import _get_espn_scorecard
            stub = await _get_espn_scorecard("cricket", espn_event_id, room.match_name)
            if stub:
                payload = {"scorecard": stub}
                await redis_set_json(cache_key, payload, ex=20)
                return payload

        return {"scorecard": None}
    except Exception as e:
        return {"scorecard": None, "error": str(e)}


@router.get("/info/{room_id}")
async def get_room_match_info(room_id: str, db: AsyncSession = Depends(get_db)):
    """Detailed match metadata (toss, umpires, series, venue) for a room."""
    try:
        rid = uuid.UUID(room_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Invalid room ID")
    result = await db.execute(select(Room).where(Room.id == rid))
    room = result.scalar_one_or_none()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    if not room.match_id or not room.match_id.startswith("espn_"):
        return {"info": None}
    event_id = room.match_id.replace("espn_", "")

    if room.sport == "football":
        from app.api.routes.matches import _get_espn_football_match_info
        from app.services.espn_service import FOOTBALL_LEAGUES
        league_slug = FOOTBALL_LEAGUES.get(room.league or "")
        if not league_slug:
            return {"info": None}
        info = await _get_espn_football_match_info(event_id, league_slug)
        return {"info": info}

    if room.sport == "cricket":
        from app.api.routes.matches import _get_espn_match_info
        info = await _get_espn_match_info(event_id)
        return {"info": info}

    return {"info": None}


@router.get("/{room_id}/mvp")
async def get_room_mvp(room_id: str, db: AsyncSession = Depends(get_db)):
    """
    Top fantasy contributors in this room — players whose collective points
    earned (across everyone who picked them) are highest. Position #1 is the
    fantasy "Man of the Match" for this room. Used by the completed-match view.
    """
    try:
        rid = uuid.UUID(room_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Invalid room ID")

    from app.models.game import Game, PlayerWeightage
    from sqlalchemy import func

    total_picks_subq = (
        select(func.count(Game.id))
        .where(Game.room_id == rid, Game.squad_locked == True)
        .scalar_subquery()
    )

    rows = await db.execute(
        select(
            PlayerWeightage.player_id,
            PlayerWeightage.player_name,
            PlayerWeightage.team,
            PlayerWeightage.player_role,
            func.sum(PlayerWeightage.points_earned).label("total_points"),
            func.count(PlayerWeightage.game_id).label("pick_count"),
        )
        .join(Game, Game.id == PlayerWeightage.game_id)
        .where(
            Game.room_id == rid,
            PlayerWeightage.selected == True,
            PlayerWeightage.points_earned > 0,
        )
        .group_by(
            PlayerWeightage.player_id,
            PlayerWeightage.player_name,
            PlayerWeightage.team,
            PlayerWeightage.player_role,
        )
        .order_by(func.sum(PlayerWeightage.points_earned).desc())
        .limit(5)
    )
    result = rows.all()

    total_picks_res = await db.execute(select(total_picks_subq))
    total_squads = int(total_picks_res.scalar() or 0)

    return {
        "total_squads": total_squads,
        "top_players": [
            {
                "player_id": r[0],
                "player_name": r[1],
                "team": r[2],
                "role": r[3] or "",
                "total_points": int(r[4] or 0),
                "pick_count": int(r[5] or 0),
                "pick_pct": round((int(r[5]) / total_squads) * 100) if total_squads else 0,
            }
            for r in result
        ],
    }


@router.post("/{room_id}/close")
async def close_room(
    room_id: str,
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """
    Let a host close their own room. Topic-room creators and admin-email
    hosts both pass watch.is_host, so this one endpoint covers both. Admin
    emails still have the broader AdminPage controls for the rest.
    """
    from app.services import watch_service
    from datetime import datetime, timezone

    try:
        rid = uuid.UUID(room_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Invalid room ID")

    result = await db.execute(select(Room).where(Room.id == rid))
    room = result.scalar_one_or_none()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not watch_service.is_host(user, room):
        raise HTTPException(status_code=403, detail="Only the host can close this room")

    if room.status == "closed":
        return _room_to_dict(room)  # Idempotent — closing a closed room is a no-op.

    room.status = "closed"
    room.completed_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(room)
    return _room_to_dict(room)


@router.get("/{room_id}")
async def get_room(room_id: str, db: AsyncSession = Depends(get_db)):
    """Get a specific room."""
    try:
        rid = uuid.UUID(room_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Invalid room ID")
    result = await db.execute(select(Room).where(Room.id == rid))
    room = result.scalar_one_or_none()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    return _room_to_dict(room)


@router.get("/{room_id}/chat")
async def get_room_chat(
    room_id: str,
    limit: int = Query(200, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
):
    """
    Chat history for a room, until the room shuts after the match.
    """
    from app.models.chat import ChatMessage

    try:
        rid = uuid.UUID(room_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Invalid room ID")

    room_result = await db.execute(select(Room).where(Room.id == rid))
    room = room_result.scalar_one_or_none()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    if not is_room_live(room):
        return []

    try:
        result = await db.execute(
            select(ChatMessage)
            .where(ChatMessage.room_id == rid)
            .order_by(ChatMessage.created_at.desc())
            .limit(limit)
        )
        return [
            {
                "id": str(m.id),
                "user_id": str(m.user_id) if m.user_id else "",
                "username": m.username,
                "message": m.message,
                "timestamp": m.created_at.isoformat() if m.created_at else None,
            }
            for m in reversed(result.scalars().all())
        ]
    except Exception as e:
        print(f"Chat history fetch failed: {e}")
        return []
