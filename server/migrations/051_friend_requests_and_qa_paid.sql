-- QA friend-request flow + temporary per-user paid-plan override.
-- Both changes are additive and safe to keep while the platform is under manual QA.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS qa_paid_override BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE friend_invites
  ADD COLUMN IF NOT EXISTS invitee_email TEXT,
  ADD COLUMN IF NOT EXISTS invitee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS friend_invites_incoming_user_idx
  ON friend_invites(invitee_id, created_at DESC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS friend_invites_incoming_email_idx
  ON friend_invites(lower(invitee_email), created_at DESC)
  WHERE status = 'pending' AND invitee_email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS friend_invites_pending_addressed_unique_idx
  ON friend_invites(inviter_id, lower(invitee_email))
  WHERE status = 'pending' AND invitee_email IS NOT NULL;
