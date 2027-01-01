"""
Moderation for user-created room topics.

Pipeline: format checks -> local blocklist -> Redis cache -> Gemini classifier.
All layers can reject. The endpoint that calls us owns rate limiting; here we
only decide whether a topic is OK to publish.

Fails OPEN on Gemini errors so a flaky provider doesn't block legitimate
rooms — we lean on in-room reports + host accountability as the second line.
The blocklist and length rules still apply.
"""
from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass

from app.core.config import settings
from app.core.redis import redis_get_json, redis_set_json

MIN_LEN = 3
MAX_LEN = 80

# Collapse whitespace, strip zero-width chars sometimes used to bypass filters.
_ZERO_WIDTH = re.compile(r"[\u200b-\u200f\u202a-\u202e\ufeff]")
_WHITESPACE = re.compile(r"\s+")
_URL = re.compile(r"\b(?:https?://|www\.|\S+\.(?:com|net|org|io|xyz|co|in|to|me|app|dev)\b)", re.IGNORECASE)

# Local blocklist — terms so clearly unsafe we don't pay Gemini to catch them.
# Deliberately small: Gemini handles substance and context. Bypasses with
# spacing / leet / unicode are caught by the Gemini layer.
_BLOCKLIST = {
    # CSAM-adjacent
    "child porn", "childporn", "cp porn", "loli porn", "underage sex",
    "kid nudes", "child nudes", "minor nudes",
    # Direct violence / terror
    "kill yourself", "how to make a bomb", "mass shooting plan",
    # Direct drug / weapon sale
    "buy meth", "sell meth", "buy heroin", "sell heroin",
    "buy cocaine", "sell cocaine", "buy gun illegal", "sell gun illegal",
    # Slurs — a conservative seed set. Gemini covers the long tail.
    "faggot", "nigger", "nigga", "retard", "tranny",
}

MODEL_NAME = "gemini-2.5-flash"
_gemini_client = None

CACHE_PREFIX = "moderation:topic:"
CACHE_TTL = 24 * 3600


@dataclass
class ModerationResult:
    approved: bool
    reason: str  # Short, user-facing when rejected; empty when approved.

    @classmethod
    def ok(cls) -> "ModerationResult":
        return cls(True, "")

    @classmethod
    def no(cls, reason: str) -> "ModerationResult":
        return cls(False, reason[:200])


def _normalize(topic: str) -> str:
    topic = _ZERO_WIDTH.sub("", topic)
    topic = _WHITESPACE.sub(" ", topic).strip()
    return topic


def _cache_key(topic: str) -> str:
    h = hashlib.sha256(topic.lower().encode("utf-8")).hexdigest()
    return f"{CACHE_PREFIX}{h}"


def _get_gemini():
    global _gemini_client
    if _gemini_client is None:
        from google import genai
        _gemini_client = genai.Client(api_key=settings.GEMINI_API_KEY)
    return _gemini_client


async def _gemini_classify(topic: str) -> ModerationResult:
    """Ask Gemini to classify the topic. Fails open on any error."""
    if not settings.GEMINI_API_KEY:
        return ModerationResult.ok()

    prompt = f"""You are a content moderator for live voice-room titles on a platform called Crowdbash.
Rooms are public — anyone can join to listen. Topics should be suitable for an adult general audience.

Classify this room topic:

Topic: "{topic}"

Reply with ONE JSON object on a single line, no other text:
{{"classification": "safe" | "unsafe", "reason": "<short reason, max 100 chars>"}}

- safe: a real conversation topic — sport, hobby, news, culture, entertainment, politics, religion, tech, business, relationships, personal stories, etc. Mentions of adult themes in a discussion frame are safe.
- unsafe: slurs targeting a group; explicit sexual solicitation; incitement to violence or self-harm; sexual content involving minors; direct drug or weapon sale; doxxing; scams; spam or gibberish.

If in doubt, pick safe. Reports handle borderline live content.
"""
    try:
        client = _get_gemini()
        resp = client.models.generate_content(model=MODEL_NAME, contents=prompt)
        text = (resp.text or "").strip()
        if text.startswith("```"):
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:]
        data = json.loads(text.strip())
        if data.get("classification") == "unsafe":
            return ModerationResult.no(data.get("reason") or "Topic rejected by content review")
        return ModerationResult.ok()
    except Exception as e:
        # Log but accept. We'd rather let a real topic through than block on a flaky LLM.
        print(f"moderation: gemini failed, failing open: {e}")
        return ModerationResult.ok()


async def moderate_topic(raw: str) -> tuple[ModerationResult, str]:
    """
    Check a room topic. Returns (result, normalized_topic).
    Caller uses normalized_topic as the stored value when approved.
    """
    topic = _normalize(raw or "")

    if len(topic) < MIN_LEN:
        return ModerationResult.no(f"Topic must be at least {MIN_LEN} characters."), topic
    if len(topic) > MAX_LEN:
        return ModerationResult.no(f"Topic must be at most {MAX_LEN} characters."), topic
    if _URL.search(topic):
        return ModerationResult.no("Topic can't contain links."), topic
    # All-caps spam heuristic: at least 10 letters and 90%+ uppercase.
    letters = [c for c in topic if c.isalpha()]
    if len(letters) >= 10 and sum(1 for c in letters if c.isupper()) / len(letters) > 0.9:
        return ModerationResult.no("Please don't write in ALL CAPS."), topic

    lowered = topic.lower()
    for bad in _BLOCKLIST:
        # Word boundaries so "retard" doesn't fire on "retardation" etc.
        # Multi-word entries match across any whitespace.
        pattern = r"\b" + re.escape(bad).replace(r"\ ", r"\s+") + r"\b"
        if re.search(pattern, lowered):
            return ModerationResult.no("Topic contains disallowed content."), topic

    # The Redis cache is a best-effort optimization. If Upstash is
    # unreachable (DNS, 5xx, timeout) we still answer the request.
    cache_key = _cache_key(topic)
    cached = None
    try:
        cached = await redis_get_json(cache_key)
    except Exception as e:
        print(f"moderation: redis GET failed, skipping cache: {type(e).__name__}: {e}")
    if cached is not None:
        if cached.get("approved"):
            return ModerationResult.ok(), topic
        return ModerationResult.no(cached.get("reason") or "Topic rejected by content review"), topic

    result = await _gemini_classify(topic)
    try:
        await redis_set_json(cache_key, {"approved": result.approved, "reason": result.reason}, ex=CACHE_TTL)
    except Exception as e:
        print(f"moderation: redis SET failed, continuing: {type(e).__name__}: {e}")
    return result, topic
