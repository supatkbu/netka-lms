-- Workflow 33 ("Discussion") — three additions to discussion_topics:
--   1. "draft" added to the status enum (ขั้นตอน "เผยแพร่หัวข้อ")
--   2. chapterId — "Module" scope (ขั้นตอน "เลือก Course หรือ Module";
--      reuses the real Chapter entity, see discussion-topic.entity.ts)
--   3. isHidden/hiddenReason/hiddenBy/hiddenByDisplayName/hiddenAt —
--      topic-level moderation takedown (ขั้นตอน "ซ่อนหรือลบ"), mirrors the
--      columns discussion_replies already has.
-- Existing rows default to isHidden=false / status untouched (no existing
-- topic is silently turned into a draft or hidden by this migration).
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_enum
        WHERE enumlabel = 'draft'
          AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'discussion_topics_status_enum')
    ) THEN
        ALTER TYPE discussion_topics_status_enum ADD VALUE 'draft';
    END IF;
END$$;

ALTER TABLE discussion_topics
    ADD COLUMN IF NOT EXISTS "chapterId" varchar,
    ADD COLUMN IF NOT EXISTS "isHidden" boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "hiddenReason" varchar,
    ADD COLUMN IF NOT EXISTS "hiddenBy" varchar,
    ADD COLUMN IF NOT EXISTS "hiddenByDisplayName" varchar,
    ADD COLUMN IF NOT EXISTS "hiddenAt" timestamp;
