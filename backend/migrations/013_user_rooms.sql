-- User-created ("topic") rooms live in the same table as match rooms.
-- Match rooms keep match_id / match_name; topic rooms carry a short
-- user-entered topic instead. room_type discriminates the two.
-- moderation_status is 'approved' by default (match rooms, created by
-- admins, skip moderation); the topic-create endpoint fills it in after
-- the moderation service runs.

-- Match identifiers are match-only now.
ALTER TABLE rooms
  ALTER COLUMN match_id DROP NOT NULL,
  ALTER COLUMN match_name DROP NOT NULL;

ALTER TABLE rooms
  ADD COLUMN IF NOT EXISTS room_type VARCHAR(10) NOT NULL DEFAULT 'match',
  ADD COLUMN IF NOT EXISTS topic VARCHAR(100),
  ADD COLUMN IF NOT EXISTS created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS moderation_status VARCHAR(20) NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS moderation_reason VARCHAR(500);

-- Enum-like checks on the new discriminators.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'rooms_room_type_check'
  ) THEN
    ALTER TABLE rooms
      ADD CONSTRAINT rooms_room_type_check CHECK (room_type IN ('match','topic'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'rooms_moderation_status_check'
  ) THEN
    ALTER TABLE rooms
      ADD CONSTRAINT rooms_moderation_status_check
        CHECK (moderation_status IN ('approved','pending','rejected'));
  END IF;
END $$;

-- Listing topic rooms: filter by type + status, sort by created_at.
CREATE INDEX IF NOT EXISTS idx_rooms_type_status_created
  ON rooms (room_type, status, created_at);

-- Rate-limit lookups: "how many rooms did this user create in the last hour".
CREATE INDEX IF NOT EXISTS idx_rooms_creator_created
  ON rooms (created_by_user_id, created_at)
  WHERE created_by_user_id IS NOT NULL;
