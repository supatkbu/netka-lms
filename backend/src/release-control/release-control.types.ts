export const FINAL_RELEASE_OWNER_AGENT = "AG31" as const;

export type ReleaseCandidateType = "SOFTWARE" | "COURSE";
export type GateAgent = "AG07" | "AG17" | "AG18" | "AG23" | "AG24" | "AG26";
export type GateStatus = "PASSED" | "FAILED";
export type DecisionStatus = "PENDING" | "RELEASED" | "REJECTED";

export interface ArtifactVersionReference {
  readonly artifactId: string;
  readonly artifactType: string;
  readonly version: string;
  readonly checksum: string;
}

export interface RegistryActor {
  readonly identity: string;
  readonly agentId: string;
}

export interface FinalDecisionActor extends RegistryActor {
  readonly permissions: readonly string[];
}

export interface FinalReleaseOwnerConfiguration {
  readonly identity: string;
  readonly agentId: typeof FINAL_RELEASE_OWNER_AGENT;
  readonly requiredPermission: string;
}

export interface GateEvidenceRecord {
  readonly evidenceId: string;
  readonly gateAgent: GateAgent;
  readonly status: GateStatus;
  readonly candidateVersion: string;
  readonly reviewer: RegistryActor;
  readonly artifact: ArtifactVersionReference;
  readonly p0Blockers: number;
  readonly p1Blockers: number;
  readonly recordedAt: string;
}

export interface FinalDecisionRecord {
  readonly status: Exclude<DecisionStatus, "PENDING">;
  readonly candidateVersion: string;
  readonly decidedBy: FinalDecisionActor;
  readonly rationale: string;
  readonly decidedAt: string;
}

export interface ReleaseCandidateRecord {
  readonly releaseCandidateId: string;
  readonly candidateType: ReleaseCandidateType;
  readonly candidateVersion: string;
  readonly registryRevision: number;
  readonly artifactReferences: readonly ArtifactVersionReference[];
  readonly creator: RegistryActor;
  readonly assessmentApplicable?: boolean;
  readonly p0Blockers: number;
  readonly p1Blockers: number;
  readonly gateEvidence: readonly GateEvidenceRecord[];
  readonly requiredGates: readonly GateAgent[];
  readonly decisionStatus: DecisionStatus;
  readonly finalDecision?: FinalDecisionRecord;
  readonly idempotencyKey: string;
  readonly createdAt: string;
  readonly previousRevision?: number;
}

export interface RegisterCandidateInput {
  readonly releaseCandidateId: string;
  readonly candidateType: ReleaseCandidateType;
  readonly candidateVersion: string;
  readonly artifactReferences: readonly ArtifactVersionReference[];
  readonly creator: RegistryActor;
  readonly assessmentApplicable?: boolean;
  readonly p0Blockers: number;
  readonly p1Blockers: number;
  readonly idempotencyKey: string;
}

export interface RecordGateEvidenceInput {
  readonly releaseCandidateId: string;
  readonly candidateVersion: string;
  readonly gateAgent: GateAgent;
  readonly status: GateStatus;
  readonly reviewer: RegistryActor;
  readonly artifact: ArtifactVersionReference;
  readonly p0Blockers: number;
  readonly p1Blockers: number;
  readonly idempotencyKey: string;
}

export interface RecordFinalDecisionInput {
  readonly releaseCandidateId: string;
  readonly candidateVersion: string;
  readonly decision: Exclude<DecisionStatus, "PENDING">;
  readonly actor?: FinalDecisionActor;
  readonly rationale: string;
  readonly idempotencyKey: string;
}

export type ReleaseControlErrorCode =
  | "MISSING_DEPENDENCY"
  | "VERSION_MISMATCH"
  | "IMMUTABLE_RECORD"
  | "GATE_BYPASS"
  | "CREATOR_REVIEWER_CONFLICT"
  | "IDEMPOTENCY_CONFLICT"
  | "FORBIDDEN"
  | "INTEGRITY_FAILURE"
  | "INVALID_INPUT"
  | "NOT_FOUND";

export class ReleaseControlError extends Error {
  constructor(
    readonly code: ReleaseControlErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ReleaseControlError";
  }
}
