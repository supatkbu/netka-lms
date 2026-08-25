import { MigrationInterface, QueryRunner } from "typeorm";

export class ReleaseControlRegistry2026082101000 implements MigrationInterface {
  name = "ReleaseControlRegistry2026082101000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE release_registry_revisions (
        row_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        release_candidate_id varchar(160) NOT NULL,
        candidate_version varchar(120) NOT NULL,
        registry_revision integer NOT NULL CHECK (registry_revision > 0),
        operation_type varchar(24) NOT NULL CHECK (operation_type IN ('REGISTER', 'GATE', 'DECISION')),
        idempotency_key varchar(200) NOT NULL,
        request_fingerprint varchar(64) NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
        snapshot_checksum varchar(64) NOT NULL CHECK (snapshot_checksum ~ '^[0-9a-f]{64}$'),
        snapshot jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_release_registry_candidate_revision
          UNIQUE (release_candidate_id, candidate_version, registry_revision),
        CONSTRAINT uq_release_registry_idempotency UNIQUE (idempotency_key)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX ix_release_registry_candidate_latest
      ON release_registry_revisions (release_candidate_id, candidate_version, registry_revision DESC)
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION reject_release_registry_mutation()
      RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'release_registry_revisions is append-only';
      END;
      $$
    `);
    await queryRunner.query(`
      CREATE TRIGGER release_registry_no_update
      BEFORE UPDATE ON release_registry_revisions
      FOR EACH ROW EXECUTE FUNCTION reject_release_registry_mutation()
    `);
    await queryRunner.query(`
      CREATE TRIGGER release_registry_no_delete
      BEFORE DELETE ON release_registry_revisions
      FOR EACH ROW EXECUTE FUNCTION reject_release_registry_mutation()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("DROP TRIGGER IF EXISTS release_registry_no_delete ON release_registry_revisions");
    await queryRunner.query("DROP TRIGGER IF EXISTS release_registry_no_update ON release_registry_revisions");
    await queryRunner.query("DROP FUNCTION IF EXISTS reject_release_registry_mutation()");
    await queryRunner.query("DROP TABLE IF EXISTS release_registry_revisions");
  }
}
