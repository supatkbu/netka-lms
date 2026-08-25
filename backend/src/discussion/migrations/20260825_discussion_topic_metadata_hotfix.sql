BEGIN;

ALTER TABLE discussion_topics
  ADD COLUMN IF NOT EXISTS "acceptedBy" varchar,
  ADD COLUMN IF NOT EXISTS "acceptedByDisplayName" varchar,
  ADD COLUMN IF NOT EXISTS "acceptedAt" timestamp,
  ADD COLUMN IF NOT EXISTS "closedBy" varchar,
  ADD COLUMN IF NOT EXISTS "closedAt" timestamp,
  ADD COLUMN IF NOT EXISTS "closeReason" text;

COMMIT;
