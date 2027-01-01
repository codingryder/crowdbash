"""
Live voice for watchalong rooms.

Anyone can listen without an account. Speaking needs a signed-in user that a
host brings on stage. Hosts are the verified emails in WATCH_HOST_EMAILS.
"""
import time
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.security import get_current_user_id, get_optional_user_id
from app.models.room import Room
from app.models.user import User
from app.services import livekit_service as lk
from app.services import watch_service as watch

router = APIRouter()

_status_cache: dict[str, tuple[float, dict]] = {}


async def _live_room(room_id: str, db: AsyncSession) -> Room:
    try:
        rid = uuid.UUID(room_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Room not found")
    room = (await db.execute(select(Room).where(Room.id == rid))).scalar_one_or_none()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    if not watch.is_room_live(room):
        raise HTTPException(status_code=410, detail="This room has closed")
    if not lk.voice_configured():
        raise HTTPException(status_code=503, detail="Voice is not set up")
    return room


async def _user(user_id: uuid.UUID | None, db: AsyncSession) -> User | None:
    if user_id is None:
        return None
    return (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()


async def _host_room(room_id: str, user_id: uuid.UUID, db: AsyncSession) -> str:
    """Check the caller hosts, and return the canonical room id."""
    room = await _live_room(room_id, db)
    if not watch.is_host(await _user(user_id, db), room):
        raise HTTPException(status_code=403, detail="Only hosts can do that")
    return str(room.id)


def _raise(e: lk.LiveKitError):
    if e.code == "not_found":
        raise HTTPException(status_code=404, detail="They have left the room")
    print(f"LiveKit error: {e}")
    raise HTTPException(status_code=502, detail="Voice server error, try again")


async def _target(rid: str, identity: str) -> dict:
    try:
        people = await lk.list_participants(rid)
    except lk.LiveKitError as e:
        _raise(e)
    person = next((p for p in people if p["identity"] == identity), None)
    if not person:
        raise HTTPException(status_code=404, detail="They have left the room")
    person["_stage"] = [
        p["identity"] for p in people if p.get("attributes", {}).get("role") in ("host", "speaker")
    ]
    return person


@router.get("/{room_id}/status")
async def voice_status(room_id: str):
    """Who's in the room, for people who haven't joined the audio yet."""
    base = {"enabled": lk.voice_configured(), "server_now": time.time()}
    try:
        rid = str(uuid.UUID(room_id))
    except ValueError:
        raise HTTPException(status_code=404, detail="Room not found")
    if not base["enabled"]:
        return {**base, "listeners": 0, "stage": []}
    cached = _status_cache.get(rid)
    if cached and time.time() - cached[0] < 8:
        return {**cached[1], **base}
    try:
        people = await lk.list_participants(rid)
    except lk.LiveKitError as e:
        print(f"voice status failed: {e}")
        people = []
    stage = [
        {"name": p.get("name", ""), "role": p["attributes"]["role"]}
        for p in people if p.get("attributes", {}).get("role") in ("host", "speaker")
    ]
    out = {"listeners": len(people) - len(stage), "stage": stage}
    if len(_status_cache) > 500:
        _status_cache.clear()
    _status_cache[rid] = (time.time(), out)
    return {**out, **base}


@router.post("/{room_id}/join")
async def join(
    room_id: str,
    user_id: uuid.UUID | None = Depends(get_optional_user_id),
    db: AsyncSession = Depends(get_db),
):
    room = await _live_room(room_id, db)
    rid = str(room.id)
    user = await _user(user_id, db)
    if user is None:
        identity, name, role = f"guest-{uuid.uuid4().hex[:12]}", "Guest", "listener"
    else:
        identity, name = str(user.id), watch.display_name(user)
        if watch.is_host(user, room):
            role = "host"
        elif await watch.is_removed(rid, identity):
            raise HTTPException(status_code=403, detail="A host removed you from this room")
        else:
            role = "speaker" if await watch.is_speaker(rid, identity) else "listener"
    return {
        "url": settings.LIVEKIT_URL,
        "token": lk.join_token(rid, identity, name, role),
        "identity": identity,
        "role": role,
        "server_now": time.time(),
    }


class HandBody(BaseModel):
    raised: bool


@router.post("/{room_id}/hand")
async def hand(
    room_id: str,
    body: HandBody,
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    rid = str((await _live_room(room_id, db)).id)
    try:
        await lk.set_hand(rid, str(user_id), body.raised)
    except lk.LiveKitError as e:
        _raise(e)
    return {"ok": True}


class StageBody(BaseModel):
    on_stage: bool


@router.post("/{room_id}/stage/{identity}")
async def stage(
    room_id: str,
    identity: str,
    body: StageBody,
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Hosts bring people up or send them back. Anyone can step down themselves."""
    if identity == str(user_id) and not body.on_stage:
        rid = str((await _live_room(room_id, db)).id)
    else:
        rid = await _host_room(room_id, user_id, db)
    person = await _target(rid, identity)
    if person.get("attributes", {}).get("role") == "host":
        raise HTTPException(status_code=400, detail="Hosts stay on stage")
    if body.on_stage:
        if identity.startswith("guest-"):
            raise HTTPException(status_code=400, detail="They need to sign in before they can speak")
        if identity not in person["_stage"] and len(person["_stage"]) >= settings.WATCH_MAX_SPEAKERS:
            raise HTTPException(status_code=409, detail=f"The stage is full ({settings.WATCH_MAX_SPEAKERS} people)")
    await watch.mark_speaker(rid, identity, body.on_stage)
    try:
        await lk.set_role(rid, identity, "speaker" if body.on_stage else "listener")
    except lk.LiveKitError as e:
        _raise(e)
    return {"ok": True}


@router.post("/{room_id}/mute/{identity}")
async def mute(
    room_id: str,
    identity: str,
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    rid = await _host_room(room_id, user_id, db)
    try:
        await lk.mute(rid, identity)
    except lk.LiveKitError as e:
        _raise(e)
    return {"ok": True}


@router.post("/{room_id}/remove/{identity}")
async def remove(
    room_id: str,
    identity: str,
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Kick from voice and chat for the rest of the match."""
    room = await _live_room(room_id, db)
    if not watch.is_host(await _user(user_id, db), room):
        raise HTTPException(status_code=403, detail="Only hosts can do that")
    rid = str(room.id)
    try:
        target = await _user(uuid.UUID(identity), db)
    except ValueError:
        target = None
    if watch.is_host(target, room):
        raise HTTPException(status_code=400, detail="You can't remove a host")
    await watch.mark_removed(rid, identity)
    await watch.mark_speaker(rid, identity, False)
    try:
        # Demote first, so any token they still hold can't publish.
        await lk.set_role(rid, identity, "listener")
        await lk.remove(rid, identity)
    except lk.LiveKitError as e:
        # Chat-only offenders aren't in the voice room; the block still holds.
        if e.code != "not_found":
            _raise(e)
    return {"ok": True}


class ClockBody(BaseModel):
    seconds: int = Field(ge=0, le=150 * 60)


@router.post("/{room_id}/clock")
async def clock(
    room_id: str,
    body: ClockBody,
    user_id: uuid.UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Host publishes the match clock on their screen. We store the moment
    that clock read 0:00, so clients can work out the host's clock any time."""
    now = time.time()
    rid = await _host_room(room_id, user_id, db)
    try:
        await lk.set_room_metadata(rid, {"clock_zero": now - body.seconds})
    except lk.LiveKitError as e:
        _raise(e)
    return {"ok": True}
