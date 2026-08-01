-- Prompt 09 compatibility follow-up. Keep this separate from migration 031 so
-- environments that applied the initial group schema also receive attribution.

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS author_role TEXT NOT NULL DEFAULT 'member';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'messages_author_role_032_check'
  ) THEN
    ALTER TABLE messages
      ADD CONSTRAINT messages_author_role_032_check
      CHECK (author_role IN ('organizer', 'member', 'curator', 'ai', 'system'));
  END IF;
END $$;
