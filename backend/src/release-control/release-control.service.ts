import { Inject, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { createHash, randomUUID } from "crypto";
import { EntityManager, QueryFailedError, Repository } from "typeorm";
import { RELEASE_CONTROL_CONFIG, ReleaseControlConfiguration } from "./release-control.config";
import { ReleaseRegistryRevisionEntity } from "./release-registry-revision.entity";
import { ArtifactVersionReference, GateAgent, RecordFinalDecisionInput, RecordGateEvidenceInput, RegisterCandidateInput, ReleaseCandidateRecord, ReleaseControlError } from "./release-control.types";

type OperationType = ReleaseRegistryRevisionEntity["operationType"];

@Injectable()
export class ReleaseControlService {
  constructor(
    @InjectRepository(ReleaseRegistryRevisionEntity) private readonly repository: Repository<ReleaseRegistryRevisionEntity>,
    @Inject(RELEASE_CONTROL_CONFIG) private readonly config: ReleaseControlConfiguration,
  ) {}

  async registerCandidate(input: RegisterCandidateInput): Promise<ReleaseCandidateRecord> {
    this.requireText(input.idempotencyKey, "idempotencyKey");
    const fingerprint = this.fingerprint("REGISTER", input);
    const replay = await this.replay(input.idempotencyKey, fingerprint);
    if (replay) return replay;
    this.requireText(input.releaseCandidateId, "releaseCandidateId");
    this.requireText(input.candidateVersion, "candidateVersion");
    this.validateActor(input.creator, "creator");
    this.validateBlockers(input.p0Blockers, input.p1Blockers);
    if (!input.artifactReferences.length) throw new ReleaseControlError("MISSING_DEPENDENCY", "Artifact references required");
    input.artifactReferences.forEach((ref) => this.validateArtifact(ref, input.candidateVersion));
    if (input.candidateType === "COURSE" && typeof input.assessmentApplicable !== "boolean") {
      throw new ReleaseControlError("MISSING_DEPENDENCY", "Course assessment applicability must be explicit");
    }
    return this.repository.manager.transaction(async (manager) => {
      const repo = manager.getRepository(ReleaseRegistryRevisionEntity);
      if (await this.findLatest(repo, input.releaseCandidateId, input.candidateVersion, true)) {
        throw new ReleaseControlError("IMMUTABLE_RECORD", "Exact candidate version exists; create a new version");
      }
      const record = this.freeze({
        releaseCandidateId: input.releaseCandidateId, candidateType: input.candidateType,
        candidateVersion: input.candidateVersion, registryRevision: 1, artifactReferences: input.artifactReferences,
        creator: input.creator, assessmentApplicable: input.assessmentApplicable, p0Blockers: input.p0Blockers,
        p1Blockers: input.p1Blockers, gateEvidence: [], requiredGates: this.requiredGates(input.candidateType, input.assessmentApplicable),
        decisionStatus: "PENDING" as const, idempotencyKey: input.idempotencyKey, createdAt: new Date().toISOString(),
      });
      return this.insertRevision(repo, "REGISTER", input.idempotencyKey, fingerprint, record);
    }).catch((error) => this.resolveWriteConflict(error, input.idempotencyKey, fingerprint));
  }

  async recordGateEvidence(input: RecordGateEvidenceInput): Promise<ReleaseCandidateRecord> {
    this.requireText(input.idempotencyKey, "idempotencyKey");
    const fingerprint = this.fingerprint("GATE", input);
    const replay = await this.replay(input.idempotencyKey, fingerprint);
    if (replay) return replay;
    return this.mutateExact("GATE", input, fingerprint, (current) => {
      this.validateActor(input.reviewer, "reviewer");
      this.validateArtifact(input.artifact, input.candidateVersion);
      this.validateBlockers(input.p0Blockers, input.p1Blockers);
      if (!current.requiredGates.includes(input.gateAgent)) throw new ReleaseControlError("GATE_BYPASS", `${input.gateAgent} not required`);
      if (input.reviewer.agentId !== input.gateAgent) throw new ReleaseControlError("FORBIDDEN", "Reviewer must match gate owner");
      if (input.reviewer.identity === current.creator.identity || input.reviewer.agentId === current.creator.agentId) {
        throw new ReleaseControlError("CREATOR_REVIEWER_CONFLICT", "Candidate creator cannot review candidate");
      }
      return { gateEvidence: [...current.gateEvidence, this.freeze({
        evidenceId: randomUUID(), gateAgent: input.gateAgent, status: input.status, candidateVersion: input.candidateVersion,
        reviewer: input.reviewer, artifact: input.artifact, p0Blockers: input.p0Blockers, p1Blockers: input.p1Blockers,
        recordedAt: new Date().toISOString(),
      })] };
    });
  }

  async recordFinalDecision(input: RecordFinalDecisionInput): Promise<ReleaseCandidateRecord> {
    this.requireText(input.idempotencyKey, "idempotencyKey");
    const fingerprint = this.fingerprint("DECISION", input);
    const replay = await this.replay(input.idempotencyKey, fingerprint);
    if (replay) return replay;
    return this.mutateExact("DECISION", input, fingerprint, (current) => {
      this.requireText(input.rationale, "rationale"); this.authorizeFinalOwner(input.actor);
      if (input.decision === "RELEASED") this.assertReleaseReady(current);
      return { decisionStatus: input.decision, finalDecision: this.freeze({ status: input.decision,
        candidateVersion: input.candidateVersion, decidedBy: input.actor!, rationale: input.rationale, decidedAt: new Date().toISOString() }) };
    });
  }

  async getCurrent(id: string, version: string): Promise<ReleaseCandidateRecord> {
    this.requireText(id, "releaseCandidateId"); this.requireText(version, "candidateVersion");
    const entity = await this.findLatest(this.repository, id, version);
    if (entity) return this.fromEntity(entity);
    if (await this.repository.findOne({ where: { releaseCandidateId: id } })) throw new ReleaseControlError("VERSION_MISMATCH", "Candidate version not registered");
    throw new ReleaseControlError("NOT_FOUND", "Release candidate not found");
  }

  async getHistory(id: string, version: string): Promise<readonly ReleaseCandidateRecord[]> {
    const rows = await this.repository.find({ where: { releaseCandidateId: id, candidateVersion: version }, order: { registryRevision: "ASC" } });
    if (!rows.length) return [await this.getCurrent(id, version)];
    return Object.freeze(rows.map((row) => this.fromEntity(row)));
  }

  private async mutateExact(operation: OperationType, input: RecordGateEvidenceInput | RecordFinalDecisionInput, fingerprint: string,
    changes: (current: ReleaseCandidateRecord) => Partial<ReleaseCandidateRecord>): Promise<ReleaseCandidateRecord> {
    return this.repository.manager.transaction(async (manager) => {
      const repo = manager.getRepository(ReleaseRegistryRevisionEntity);
      const current = this.fromEntity(await this.requireLatestExact(manager, input.releaseCandidateId, input.candidateVersion));
      this.requirePending(current);
      const record = this.freeze({ ...current, ...changes(current), registryRevision: current.registryRevision + 1,
        previousRevision: current.registryRevision, idempotencyKey: input.idempotencyKey });
      return this.insertRevision(repo, operation, input.idempotencyKey, fingerprint, record);
    }).catch((error) => this.resolveWriteConflict(error, input.idempotencyKey, fingerprint));
  }

  private async requireLatestExact(manager: EntityManager, id: string, version: string) {
    const repo = manager.getRepository(ReleaseRegistryRevisionEntity);
    const exact = await this.findLatest(repo, id, version, true);
    if (exact) return exact;
    if (await repo.findOne({ where: { releaseCandidateId: id } })) throw new ReleaseControlError("VERSION_MISMATCH", "Candidate version not registered");
    throw new ReleaseControlError("NOT_FOUND", "Release candidate not found");
  }

  private findLatest(repo: Repository<ReleaseRegistryRevisionEntity>, id: string, version: string, lock = false) {
    const query = repo.createQueryBuilder("revision").where("revision.release_candidate_id = :id", { id })
      .andWhere("revision.candidate_version = :version", { version }).orderBy("revision.registry_revision", "DESC").limit(1);
    if (lock) query.setLock("pessimistic_write");
    return query.getOne();
  }

  private async insertRevision(repo: Repository<ReleaseRegistryRevisionEntity>, operationType: OperationType, idempotencyKey: string,
    requestFingerprint: string, record: ReleaseCandidateRecord) {
    const snapshot = JSON.parse(JSON.stringify(record)) as Record<string, unknown>;
    await repo.insert(repo.create({ releaseCandidateId: record.releaseCandidateId, candidateVersion: record.candidateVersion,
      registryRevision: record.registryRevision, operationType, idempotencyKey, requestFingerprint,
      snapshotChecksum: this.checksum(snapshot), snapshot }));
    return record;
  }

  private async replay(key: string, fingerprint: string): Promise<ReleaseCandidateRecord | undefined> {
    if (!key?.trim()) return undefined;
    const existing = await this.repository.findOne({ where: { idempotencyKey: key } });
    if (!existing) return undefined;
    if (existing.requestFingerprint !== fingerprint) throw new ReleaseControlError("IDEMPOTENCY_CONFLICT", "Idempotency key reused for different inputs");
    return this.fromEntity(existing);
  }

  private async resolveWriteConflict(error: unknown, key: string, fingerprint: string) {
    if (error instanceof ReleaseControlError) throw error;
    if (error instanceof QueryFailedError) {
      const replay = await this.replay(key, fingerprint); if (replay) return replay;
      throw new ReleaseControlError("IMMUTABLE_RECORD", "Concurrent registry write conflict; retry idempotently");
    }
    throw error;
  }

  private fromEntity(entity: ReleaseRegistryRevisionEntity): ReleaseCandidateRecord {
    if (this.checksum(entity.snapshot) !== entity.snapshotChecksum) throw new ReleaseControlError("INTEGRITY_FAILURE", "Stored snapshot checksum mismatch");
    const record = entity.snapshot as unknown as ReleaseCandidateRecord;
    if (record.releaseCandidateId !== entity.releaseCandidateId || record.candidateVersion !== entity.candidateVersion ||
      record.registryRevision !== entity.registryRevision || record.idempotencyKey !== entity.idempotencyKey) {
      throw new ReleaseControlError("INTEGRITY_FAILURE", "Stored snapshot metadata mismatch");
    }
    return this.freeze(record);
  }

  private assertReleaseReady(current: ReleaseCandidateRecord): void {
    const latest = new Map<GateAgent, (typeof current.gateEvidence)[number]>(); current.gateEvidence.forEach((item) => latest.set(item.gateAgent, item));
    const unresolved = current.requiredGates.filter((gate) => latest.get(gate)?.status !== "PASSED");
    if (unresolved.length) throw new ReleaseControlError("GATE_BYPASS", `Unresolved gates: ${unresolved.join(", ")}`);
    const evidence = [...latest.values()];
    const p0 = current.p0Blockers + evidence.reduce((sum, item) => sum + item.p0Blockers, 0);
    const p1 = current.p1Blockers + evidence.reduce((sum, item) => sum + item.p1Blockers, 0);
    if (p0 || p1) throw new ReleaseControlError("GATE_BYPASS", `Release blocked by P0=${p0}, P1=${p1}`);
  }

  private authorizeFinalOwner(actor: RecordFinalDecisionInput["actor"]): void {
    if (!actor?.identity || !actor.agentId || !actor.permissions) throw new ReleaseControlError("MISSING_DEPENDENCY", "Verified Final Release Owner actor required");
    const owner = this.config.finalOwner;
    if (!owner) throw new ReleaseControlError("MISSING_DEPENDENCY", "Final Release Owner configuration is required");
    if (actor.identity !== owner.identity || actor.agentId !== owner.agentId || !actor.permissions.includes(owner.requiredPermission)) {
      throw new ReleaseControlError("FORBIDDEN", "Only explicitly configured Final Release Owner may decide");
    }
  }

  private requiredGates(type: RegisterCandidateInput["candidateType"], assessment?: boolean): readonly GateAgent[] {
    return Object.freeze(type === "SOFTWARE" ? ["AG23", "AG24"] : assessment ? ["AG07", "AG17", "AG18", "AG26"] : ["AG07", "AG18", "AG26"]);
  }
  private requirePending(record: ReleaseCandidateRecord) { if (record.decisionStatus !== "PENDING") throw new ReleaseControlError("IMMUTABLE_RECORD", "Decided candidate immutable"); }
  private fingerprint(operation: string, input: unknown) { return this.checksum({ operation, input }); }
  private checksum(value: unknown) { return createHash("sha256").update(this.stableStringify(value)).digest("hex"); }
  private stableStringify(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map((item) => this.stableStringify(item)).join(",")}]`;
    if (value && typeof value === "object") { const object = value as Record<string, unknown>;
      return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${this.stableStringify(object[key])}`).join(",")}}`; }
    return JSON.stringify(value);
  }
  private validateArtifact(ref: ArtifactVersionReference, candidateVersion: string) {
    this.requireText(ref.artifactId, "artifactId"); this.requireText(ref.artifactType, "artifactType"); this.requireText(ref.version, "artifact version"); this.requireText(ref.checksum, "artifact checksum");
    if (ref.version !== candidateVersion) throw new ReleaseControlError("VERSION_MISMATCH", "Artifact version must exactly match candidateVersion");
  }
  private validateActor(actor: { identity: string; agentId: string }, label: string) { this.requireText(actor.identity, `${label}.identity`); this.requireText(actor.agentId, `${label}.agentId`); }
  private validateBlockers(p0: number, p1: number) { if (!Number.isInteger(p0) || p0 < 0 || !Number.isInteger(p1) || p1 < 0) throw new ReleaseControlError("INVALID_INPUT", "P0/P1 must be non-negative integers"); }
  private requireText(value: string | undefined, label: string) { if (!value?.trim()) throw new ReleaseControlError("MISSING_DEPENDENCY", `${label} required`); }
  private freeze<T>(value: T): Readonly<T> { if (value && typeof value === "object" && !Object.isFrozen(value)) { Object.values(value as object).forEach((nested) => this.freeze(nested)); Object.freeze(value); } return value; }
}
