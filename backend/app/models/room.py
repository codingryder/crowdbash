from sqlalchemy import Column, String, Integer, Numeric, DateTime, Boolean
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.sql import func
from app.core.database import Base
import uuid


class Room(Base):
    __tablename__ = "rooms"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # 'match' (admin-created around a fixture) or 'topic' (user-created, any subject).
    room_type = Column(String(10), nullable=False, default="match")
    # User-entered title for topic rooms; NULL for match rooms (which use match_name).
    topic = Column(String(100), nullable=True)
    # Creator for topic rooms; also the default host of the room. NULL for match rooms.
    created_by_user_id = Column(UUID(as_uuid=True), nullable=True)
    # Moderation state for topic rooms. Match rooms default to 'approved'.
    moderation_status = Column(String(20), nullable=False, default="approved")
    moderation_reason = Column(String(500), nullable=True)
    # Match fields: NOT NULL for match rooms, NULL for topic rooms.
    match_id = Column(String(100), nullable=True)
    match_name = Column(String(200), nullable=True)
    match_format = Column(String(100))
    venue = Column(String(200))
    status = Column(String(20), default="open")
    current_over = Column(Numeric(4, 1), default=0)
    fan_count = Column(Integer, default=0)
    sport = Column(String(20), nullable=False, default="cricket")
    league = Column(String(100), nullable=True)
    season = Column(String(20), nullable=True)
    match_progress = Column(JSONB, default={})
    match_date = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    completed_at = Column(DateTime(timezone=True), nullable=True)
    admin_created = Column(Boolean, default=False)
    # Persisted reshuffle window state so reload/reconnect users still see
    # the active window with correct remaining time. NULL when no window is
    # active. Set on open, cleared on close.
    edit_window_closes_at = Column(DateTime(timezone=True), nullable=True)
    # Official playing XI tracking (set when team sheets drop, ~30 min pre-match).
    # playing_xi shape: { team_a, team_b, xi_a: [names], xi_b: [names] }.
    # Stays NULL until we get a confident result from Gemini.
    playing_xi_announced_at = Column(DateTime(timezone=True), nullable=True)
    playing_xi = Column(JSONB, nullable=True)
    # When match_squads was last refreshed from a live source (Gemini for
    # football, adapter chain for cricket). NULL means never synced — the
    # row was either populated manually via the legacy admin endpoint or
    # not at all. Used to detect stale rosters between transfer windows.
    squads_last_refreshed_at = Column(DateTime(timezone=True), nullable=True)
    # Admin override: when true, the late-join window stays open for this
    # specific room regardless of the hardcoded LATE_JOIN_ROOMS map. Lets
    # admins extend team-build past kickoff without a code deploy.
    late_join_enabled = Column(Boolean, default=False)
    # Persisted "player edit window" state — distinct from edit_window_closes_at
    # (which is just for blind power-reshuffles). When this timestamp is in
    # the future, users can also join, swap players, and edit XI. Set when
    # admin opens the window with a duration; cleared on close / expiry.
    player_edit_window_closes_at = Column(DateTime(timezone=True), nullable=True)
