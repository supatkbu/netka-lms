import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique } from "typeorm";

@Entity("release_registry_revisions")
@Unique("uq_release_registry_candidate_revision", ["releaseCandidateId", "candidateVersion", "registryRevision"])
@Index("ix_release_registry_candidate_latest", ["releaseCandidateId", "candidateVersion", "registryRevision"])
export class ReleaseRegistryRevisionEntity {
  @PrimaryGeneratedColumn("uuid", { name: "row_id" })
  rowId: string;

  @Column({ name: "release_candidate_id", type: "varchar", length: 160 })
  releaseCandidateId: string;

  @Column({ name: "candidate_version", type: "varchar", length: 120 })
  candidateVersion: string;

  @Column({ name: "registry_revision", type: "integer" })
  registryRevision: number;

  @Column({ name: "operation_type", type: "varchar", length: 24 })
  operationType: "REGISTER" | "GATE" | "DECISION";

  @Index("uq_release_registry_idempotency", { unique: true })
  @Column({ name: "idempotency_key", type: "varchar", length: 200 })
  idempotencyKey: string;

  @Column({ name: "request_fingerprint", type: "varchar", length: 64 })
  requestFingerprint: string;

  @Column({ name: "snapshot_checksum", type: "varchar", length: 64 })
  snapshotChecksum: string;

  @Column({ name: "snapshot", type: "jsonb" })
  snapshot: Record<string, unknown>;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
