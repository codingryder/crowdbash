"""
Thin LiveKit client: mints access tokens and calls the RoomService API.

LiveKit tokens are plain HS256 JWTs and RoomService is JSON over HTTP, so
PyJWT + httpx (both already dependencies) are all we need.
"""
import json
import time

import httpx
import jwt

from app.core.config import settings

# A LiveKit token stays usable until it expires, even after its owner was
# removed, so keep it just long enough to connect. Connected clients get
# refreshed tokens from LiveKit itself.
JOIN_TOKEN_TTL = 120


class LiveKitError(Exception):
    def __init__(self, code: str, message: str = ""):
        super().__init__(f"{code}: {message}")
        self.code = code


def voice_configured() -> bool:
    return bool(settings.LIVEKIT_URL and settings.LIVEKIT_API_KEY and settings.LIVEKIT_API_SECRET)


def livekit_room(room_id: str) -> str:
    return f"cb-{room_id}"


def _sign(claims: dict, ttl: int) -> str:
    now = int(time.time())
    return jwt.encode(
        # 10s of leeway for clock drift between us and LiveKit
        {"iss": settings.LIVEKIT_API_KEY, "nbf": now - 10, "exp": now + ttl, **claims},
        settings.LIVEKIT_API_SECRET,
        algorithm="HS256",
    )


def join_token(room_id: str, identity: str, name: str, role: str) -> str:
    on_stage = role in ("host", "speaker")
    return _sign({
        "sub": identity,
        "name": name,
        "attributes": {"role": role},
        "video": {
            "roomJoin": True,
            "room": livekit_room(room_id),
            "canSubscribe": True,
            "canPublish": on_stage,
            "canPublishData": False,
            "canPublishSources": ["microphone"],
        },
    }, JOIN_TOKEN_TTL)


async def _call(method: str, room_id: str, body: dict) -> dict:
    room = livekit_room(room_id)
    base = settings.LIVEKIT_URL.replace("wss://", "https://").replace("ws://", "http://").rstrip("/")
    token = _sign({"video": {"roomAdmin": True, "room": room}}, 60)
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            res = await client.post(
                f"{base}/twirp/livekit.RoomService/{method}",
                json={"room": room, **body},
                headers={"Authorization": f"Bearer {token}"},
            )
    except httpx.HTTPError as e:
        raise LiveKitError("unavailable", str(e))
    if res.status_code != 200:
        try:
            err = res.json()
        except ValueError:
            err = {}
        raise LiveKitError(err.get("code", f"http_{res.status_code}"), err.get("msg", ""))
    return res.json()


async def list_participants(room_id: str) -> list[dict]:
    """Everyone connected. Empty when the audio room doesn't exist yet."""
    try:
        return (await _call("ListParticipants", room_id, {})).get("participants", [])
    except LiveKitError as e:
        if e.code == "not_found":
            return []
        raise


async def set_role(room_id: str, identity: str, role: str) -> None:
    """Move someone on or off the stage. Taking publish rights away also
    makes LiveKit drop their mic track. An empty attribute value deletes it."""
    await _call("UpdateParticipant", room_id, {
        "identity": identity,
        "attributes": {"role": role, "hand": ""},
        "permission": {
            "canSubscribe": True,
            "canPublish": role in ("host", "speaker"),
            "canPublishData": False,
            "canPublishSources": ["MICROPHONE"],
        },
    })


async def set_hand(room_id: str, identity: str, raised: bool) -> None:
    await _call("UpdateParticipant", room_id, {
        "identity": identity,
        "attributes": {"hand": str(int(time.time())) if raised else ""},
    })


async def mute(room_id: str, identity: str) -> None:
    p = await _call("GetParticipant", room_id, {"identity": identity})
    for track in p.get("tracks", []):
        if not track.get("muted"):
            await _call("MutePublishedTrack", room_id, {
                "identity": identity, "trackSid": track["sid"], "muted": True,
            })


async def remove(room_id: str, identity: str) -> None:
    await _call("RemoveParticipant", room_id, {"identity": identity})


async def set_room_metadata(room_id: str, metadata: dict) -> None:
    await _call("UpdateRoomMetadata", room_id, {"metadata": json.dumps(metadata)})
