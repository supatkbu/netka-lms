import { Inject, Injectable, Optional } from "@nestjs/common";
import { randomUUID } from "crypto";
import {
  ArtifactVersionReference,
  FINAL_RELEASE_OWNER_AGENT,
  FinalReleaseOwnerConfiguration,
  GateAgent,
  RecordFinalDecisionInput,
  RecordGateEvidenceInput,
  RegisterCandidateInput,
  ReleaseCandidateRecord,
  ReleaseControlError,
} from "./release-control.types";

export const FINAL_RELEASE_OWNER_CONFIG = Symbol("FINAL_RELEASE_OWNER_CONFIG");

interface IdempotencyEntry {
  fingerprint: string;
  record: ReleaseCandidateRecord;
}

@Injectable()
export class ReleaseControlService {
  private readonly histories = new Map<string, readonly ReleaseCandidateRecord[]>();
  private readonly idempotency = new Map<string, IdempotencyEntry>();

  constructor(
    @Optional()
    @Inject(FINAL_RELEASE_OWNER_CONFIG)
    private readonly finalOwner?: FinalReleaseOwnerConfiguration,
  ) {}

  registerCandidate(input: RegisterCandidateInput): ReleaseCandidateRecord {
    const fingerprint = this.fingerprint("REGISTER", input);
    const replay = this.replay(input.idempotencyKey, fingerprint);
    if (replay) return replay;

    this.requireText(input.releaseCandidateId, "releaseCandidateId");
    this.requireText(input.candidateVersion, "candidateVersion");
    this.requireText(input.idempotencyKey, "idempotencyKey");
    this.validateActor(input.creator, "creator");
    this.validateBlockers(input.p0Blockers, input.p1Blockers);
    if (!input.artifactReferences.length) {
      throw new ReleaseControlError("MISSING_DEPENDENCY", "At least one versioned artifact reference is required");
    }
    input.artifactReferences.forEach((reference) => this.validateArtifact(reference));
    if (input.candidateType === "COURSE" && typeof input.assessmentApplicable !== "boolean") {
      throw new ReleaseControlError(
        "MISSING_DEPENDENCY",
        "assessmentApplicable must be explicit for a course candidate; AG17 applicability cannot be inferred",
      );
    }

    const key = this.candidateKey(input.releaseCandidateId, input.candidateVersion);
    if (this.histories.has(key)) {
      throw new ReleaseControlError("IMMUTABLE_RECORD", `Candidate ${key} is already registered`);
    }

    const record = this.freeze({
      releaseCandidateId: input.releaseCandidateId,
      candidateType: input.candidateType,
      candidateVersion: input.candidateVersion,
      registryRevision: 1,
      artifactReferences: input.artifactReferences,
      creator: input.creator,
      assessmentApplicable: input.assessmentApplicable,
      p0Blockers: input.p0Blockers,
      p1Blockers: input.p1Blockers,
      gateEvidence: [],
      requiredGates: this.requiredGates(input.candidateType, input.assessmentApplicable),
      decisionStatus: "PENDING" as const,
      idempotencyKey: input.idempotencyKey,
      createdAt: new Date().toISOString(),
    });
    this.histories.set(key, Object.freeze([record]));
    this.idempotency.set(input.idempotencyKey, { fingerprint, record });
    return record;
  }

  recordGateEvidence(input: RecordGateEvidenceInput): ReleaseCandidateRecord {
    const fingerprint = this.fingerprint("GATE", input);
    const replay = this.replay(input.idempotencyKey, fingerprint);
    if (replay) return replay;

    const current = this.requireCurrent(input.releaseCandidateId, input.candidateVersion);
    this.requirePending(current);
    this.requireText(input.idempotencyKey, "idempotencyKey");
    this.validateActor(input.reviewer, "reviewer");
    this.validateArtifact(input.artifact);
    this.validateBlockers(input.p0Blockers, input.p1Blockers);
    if (!current.requiredGates.includes(input.gateAgent)) {
      throw new ReleaseControlError("GATE_BYPASS", `${input.gateAgent} is not a required gate for this candidate`);
    }
    if (input.reviewer.agentId !== input.gateAgent) {
      throw new ReleaseControlError("FORBIDDEN", "Reviewer agentId must match the gate owner");
    }
    if (input.reviewer.identity === current.creator.identity || input.reviewer.agentId === current.creator.agentId) {
      throw new ReleaseControlError(
        "CREATOR_REVIEWER_CONFLICT",
        "The candidate creator cannot independently review the same candidate",
      );
    }

    const evidence = this.freeze({
      evidenceId: randomUUID(),
      gateAgent: input.gateAgent,
      status: input.status,
      candidateVersion: input.candidateVersion,
      reviewer: input.reviewer,
      artifact: input.artifact,
      p0Blockers: input.p0Blockers,
      p1Blockers: input.p1Blockers,
      recordedAt: new Date().toISOString(),
    });
    return this.append(current, input.idempotencyKey, fingerprint, {
      gateEvidence: [...current.gateEvidence, evidence],
    });
  }

  recordFinalDecision(input: RecordFinalDecisionInput): ReleaseCandidateRecord {
    const fingerprint = this.fingerprint("DECISION", input);
    const replay = this.replay(input.idempotencyKey, fingerprint);
    if (replay) return replay;

    const current = this.requireCurrent(input.releaseCandidateId, input.candidateVersion);
    this.requirePending(current);
    this.requireText(input.idempotencyKey, "idempotencyKey");
    this.requireText(input.rationale, "rationale");
    this.authorizeFinalOwner(input.actor);
    if (input.decision === "RELEASED") this.assertReleaseReady(current);

    const finalDecision = this.freeze({
      status: input.decision,
      candidateVersion: input.candidateVersion,
      decidedBy: input.actor!,
      rationale: input.rationale,
      decidedAt: new Date().toISOString(),
    });
    return this.append(current, input.idempotencyKey, fingerprint, {
      decisionStatus: input.decision,
      finalDecision,
    });
  }

  getCurrent(releaseCandidateId: string, candidateVersion: string): ReleaseCandidateRecord {
    return this.requireCurrent(releaseCandidateId, candidateVersion);
  }

  getHistory(releaseCandidateId: string, candidateVersion: string): readonly ReleaseCandidateRecord[] {
    const history = this.histories.get(this.candidateKey(releaseCandidateId, candidateVersion));
    if (!history) throw new ReleaseControlError("NOT_FOUND", "Release candidate was not found");
    return history;
  }

  private assertReleaseReady(current: ReleaseCandidateRecord): void {
    const latestByGate = new Map<GateAgent, (typeof current.gateEvidence)[number]>();
    current.gateEvidence.forEach((evidence) => latestByGate.set(evidence.gateAgent, evidence));
    const unresolved = current.requiredGates.filter((gate) => latestByGate.get(gate)?.status !== "PASSED");
    if (unresolved.length) {
      throw new ReleaseControlError(
        "GATE_BYPASS",
        `All required gates must pass; unresolved gates: ${unresolved.join(", ")}`,
      );
    }
    const evidence = [...latestByGate.values()];
    const p0 = current.p0Blockers + evidence.reduce((sum, item) => sum + item.p0Blockers, 0);
    const p1 = current.p1Blockers + evidence.reduce((sum, item) => sum + item.p1Blockers, 0);
    if (p0 > 0 || p1 > 0) {
      throw new ReleaseControlError("GATE_BYPASS", `Release blocked by P0=${p0}, P1=${p1}`);
    }
  }

  private authorizeFinalOwner(actor: RecordFinalDecisionInput["actor"]): void {
    if (!this.finalOwner || !actor?.identity || !actor.agentId || !actor.permissions) {
      throw new ReleaseControlError(
        "MISSING_DEPENDENCY",
        "Configured Final Release Owner identity, agent, actor identity, and permissions are required",
      );
    }
    if (
      this.finalOwner.agentId !== FINAL_RELEASE_OWNER_AGENT ||
      actor.agentId !== FINAL_RELEASE_OWNER_AGENT ||
      actor.identity !== this.finalOwner.identity ||
      !actor.permissions.includes(this.finalOwner.requiredPermission)
    ) {
      throw new ReleaseControlError("FORBIDDEN", "Only the explicitly configured Final Release Owner may decide");
    }
  }

  private append(
    current: ReleaseCandidateRecord,
    idempotencyKey: string,
    fingerprint: string,
    changes: Partial<ReleaseCandidateRecord>,
  ): ReleaseCandidateRecord {
    const record = this.freeze({
      ...current,
      ...changes,
      registryRevision: current.registryRevision + 1,
      previousRevision: current.registryRevision,
      idempotencyKey,
    });
    const key = this.candidateKey(current.releaseCandidateId, current.candidateVersion);
    const history = this.histories.get(key)!;
    this.histories.set(key, Object.freeze([...history, record]));
    this.idempotency.set(idempotencyKey, { fingerprint, record });
    return record;
  }

  private requireCurrent(releaseCandidateId: string, candidateVersion: string): ReleaseCandidateRecord {
    this.requireText(releaseCandidateId, "releaseCandidateId");
    this.requireText(candidateVersion, "candidateVersion");
    const exact = this.histories.get(this.candidateKey(releaseCandidateId, candidateVersion));
    if (exact) return exact[exact.length - 1];
    const hasDifferentVersion = [...this.histories.keys()].some((key) => key.startsWith(`${releaseCandidateId}@`));
    if (hasDifferentVersion) {
      throw new ReleaseControlError("VERSION_MISMATCH", "The supplied candidate version is not the registered version");
    }
    throw new ReleaseControlError("NOT_FOUND", "Release candidate was not found");
  }

  private requiredGates(type: RegisterCandidateInput["candidateType"], assessment?: boolean): readonly GateAgent[] {
    if (type === "SOFTWARE") return Object.freeze(["AG23", "AG24"] as GateAgent[]);
    return Object.freeze(
      assessment ? (["AG07", "AG17", "AG18", "AG26"] as GateAgent[]) : (["AG07", "AG18", "AG26"] as GateAgent[]),
    );
  }

  private requirePending(record: ReleaseCandidateRecord): void {
    if (record.decisionStatus !== "PENDING") {
      throw new ReleaseControlError("IMMUTABLE_RECORD", "A decided candidate is immutable; register a new version");
    }
  }

  private replay(idempotencyKey: string, fingerprint: string): ReleaseCandidateRecord | undefined {
    const existing = this.idempotency.get(idempotencyKey);
    if (!existing) return undefined;
    if (existing.fingerprint !== fingerprint) {
      throw new ReleaseControlError("IDEMPOTENCY_CONFLICT", "Idempotency key was already used for different inputs");
    }
    return existing.record;
  }

  private fingerprint(operation: string, input: unknown): string {
    return JSON.stringify({ operation, input });
  }

  private validateArtifact(reference: ArtifactVersionReference): void {
    this.requireText(reference.artifactId, "artifactId");
    this.requireText(reference.artifactType, "artifactType");
    this.requireText(reference.version, "artifact version");
    this.requireText(reference.checksum, "artifact checksum");
  }

  private validateActor(actor: { identity: string; agentId: string }, label: string): void {
    this.requireText(actor.identity, `${label}.identity`);
    this.requireText(actor.agentId, `${label}.agentId`);
  }

  private validateBlockers(p0: number, p1: number): void {
    if (!Number.isInteger(p0) || p0 < 0 || !Number.isInteger(p1) || p1 < 0) {
      throw new ReleaseControlError("INVALID_INPUT", "P0/P1 blocker counts must be non-negative integers");
    }
  }

  private requireText(value: string | undefined, label: string): void {
    if (!value?.trim()) throw new ReleaseControlError("MISSING_DEPENDENCY", `${label} is required`);
  }

  private candidateKey(id: string, version: string): string {
    return `${id}@${version}`;
  }

  private freeze<T>(value: T): Readonly<T> {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      Object.values(value as object).forEach((nested) => this.freeze(nested));
      Object.freeze(value);
    }
    return value;
  }
}
