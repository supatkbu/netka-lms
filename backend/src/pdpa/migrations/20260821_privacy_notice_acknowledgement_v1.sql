-- PDPA-02: distinguish new Privacy Notice acknowledgements from the legacy
-- data-processing consent history without rewriting that history as if users
-- had acknowledged a notice they were never shown.
--
-- Apply with psql -v ON_ERROR_STOP=1 before starting a production backend
-- built with synchronize=false. This migration is rerunnable.

BEGIN;

-- A previous local synchronize may already have installed an older trigger.
-- Remove it temporarily so this migration can classify legacy rows first.
DROP TRIGGER IF EXISTS consent_records_append_only ON consent_records;

ALTER TABLE consent_records
  ADD COLUMN IF NOT EXISTS "recordType" varchar,
  ADD COLUMN IF NOT EXISTS "noticeVersion" varchar;

-- Legacy rows (including granted=false withdrawals) remain legacy evidence.
-- In particular, never infer an acknowledgement version from their date or
-- source. Rows written by the new API always have an explicit noticeVersion.
UPDATE consent_records
SET "recordType" = 'legacy_data_processing_consent'
WHERE "recordType" IS NULL
   OR ("recordType" = 'privacy_notice_acknowledgement' AND "noticeVersion" IS NULL);

ALTER TABLE consent_records
  ALTER COLUMN "recordType" DROP DEFAULT,
  ALTER COLUMN "recordType" SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'CHK_consent_records_record_semantics'
      AND conrelid = 'consent_records'::regclass
  ) THEN
    ALTER TABLE consent_records
      ADD CONSTRAINT "CHK_consent_records_record_semantics" CHECK (
        ("recordType" = 'legacy_data_processing_consent')
        OR
        (
          "recordType" = 'privacy_notice_acknowledgement'
          AND "noticeVersion" IS NOT NULL
          AND granted IS TRUE
        )
      );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION deny_consent_record_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'consent_records is append-only; % is not permitted', TG_OP
    USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER consent_records_append_only
BEFORE UPDATE OR DELETE ON consent_records
FOR EACH ROW EXECUTE FUNCTION deny_consent_record_mutation();

COMMIT;

-- Rollback of the immutability control only (do not drop evidence columns or
-- rewrite evidence during an operational rollback):
-- DROP TRIGGER IF EXISTS consent_records_append_only ON consent_records;
-- DROP FUNCTION IF EXISTS deny_consent_record_mutation();
