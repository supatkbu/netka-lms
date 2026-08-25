BEGIN;

ALTER TABLE discussion_topics
  ADD COLUMN IF NOT EXISTS "acceptedBy" varchar,
  ADD COLUMN IF NOT EXISTS "acceptedByDisplayName" varchar,
  ADD COLUMN IF NOT EXISTS "acceptedAt" timestamp,
  ADD COLUMN IF NOT EXISTS "closedBy" varchar,
  ADD COLUMN IF NOT EXISTS "closedAt" timestamp,
  ADD COLUMN IF NOT EXISTS "closeReason" text;

UPDATE discussion_categories
SET description = 'การวิเคราะห์ Error, Log และ Performance สำหรับแลกเปลี่ยนความรู้'
WHERE key = 'troubleshooting';

UPDATE discussion_categories
SET name = 'Knowledge Management',
    description = 'องค์ความรู้ที่รวบรวม ตรวจสอบ และพร้อมนำกลับมาใช้'
WHERE key = 'general_knowledge';

ALTER TABLE discussion_topics
  DROP CONSTRAINT IF EXISTS "CK_discussion_resolved_has_accepted_answer",
  DROP CONSTRAINT IF EXISTS "CK_discussion_closed_has_metadata";

ALTER TABLE discussion_topics
  ADD CONSTRAINT "CK_discussion_resolved_has_accepted_answer"
    CHECK (status <> 'resolved' OR ("acceptedReplyId" IS NOT NULL AND "acceptedBy" IS NOT NULL AND "acceptedAt" IS NOT NULL)),
  ADD CONSTRAINT "CK_discussion_closed_has_metadata"
    CHECK (status <> 'closed' OR ("closedBy" IS NOT NULL AND "closedAt" IS NOT NULL AND length(trim("closeReason")) > 0));

COMMIT;
