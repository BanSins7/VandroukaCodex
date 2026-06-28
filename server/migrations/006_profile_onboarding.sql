ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_complete BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_step INTEGER NOT NULL DEFAULT 0;

-- Existing accounts with a filled home city are treated as onboarded.
UPDATE users
SET profile_complete = true,
    onboarding_step = GREATEST(onboarding_step, 5)
WHERE profile_complete = false
  AND NULLIF(TRIM(COALESCE(profile_json->>'homeCity', '')), '') IS NOT NULL;
