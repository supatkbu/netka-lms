import { ReleaseControlConfiguration } from "./release-control.config";
import { ReleaseControlService } from "./release-control.service";
import { ArtifactVersionReference, GateAgent, ReleaseControlError } from "./release-control.types";

const config: ReleaseControlConfiguration = {
  finalOwner: { identity: "release-owner@example.test", agentId: "AG31", requiredPermission: "release:decide" },
  actorsBySubject: {},
};

const artifact = (artifactId: string, version = "2.4.0"): ArtifactVersionReference => ({
  artifactId, artifactType: "TEST_REPORT", version, checksum: `sha256:${artifactId}-${version}`,
});

function createRepository() {
  const rows: any[] = [];
  const repo: any = {
    manager: { transaction: jest.fn(async (work: (manager: any) => unknown) => work({ getRepository: () => repo })) },
    create: jest.fn((value: any) => ({ rowId: `row-${rows.length + 1}`, createdAt: new Date(), ...value })),
    insert: jest.fn(async (value: any) => { rows.push(value); }),
    findOne: jest.fn(async ({ where }: any) => rows
      .filter((row) => Object.entries(where).every(([key, value]) => row[key] === value))
      .sort((a, b) => b.registryRevision - a.registryRevision)[0] ?? null),
    find: jest.fn(async ({ where }: any) => rows
      .filter((row) => Object.entries(where).every(([key, value]) => row[key] === value))
      .sort((a, b) => a.registryRevision - b.registryRevision)),
    createQueryBuilder: jest.fn(() => {
      let id = "";
      let version = "";
      const query: any = {
        where: jest.fn((_sql: string, params: any) => { id = params.id; return query; }),
        andWhere: jest.fn((_sql: string, params: any) => { version = params.version; return query; }),
        orderBy: jest.fn(() => query), limit: jest.fn(() => query), setLock: jest.fn(() => query),
        getOne: jest.fn(async () => rows
          .filter((row) => row.releaseCandidateId === id && row.candidateVersion === version)
          .sort((a, b) => b.registryRevision - a.registryRevision)[0] ?? null),
      };
      return query;
    }),
  };
  return repo;
}

const createService = (ownerConfig: ReleaseControlConfiguration = config) =>
  new ReleaseControlService(createRepository(), ownerConfig);

async function registerSoftware(service: ReleaseControlService) {
  return service.registerCandidate({
    releaseCandidateId: "rc-software", candidateType: "SOFTWARE", candidateVersion: "2.4.0",
    artifactReferences: [artifact("build")], creator: { identity: "builder@example.test", agentId: "AG20" },
    p0Blockers: 0, p1Blockers: 0, idempotencyKey: "register-software-2.4.0",
  });
}

async function passGate(service: ReleaseControlService, gateAgent: GateAgent, key = `gate-${gateAgent}`) {
  return service.recordGateEvidence({
    releaseCandidateId: "rc-software", candidateVersion: "2.4.0", gateAgent, status: "PASSED",
    reviewer: { identity: `${gateAgent.toLowerCase()}@example.test`, agentId: gateAgent },
    artifact: artifact(`${gateAgent}-report`), p0Blockers: 0, p1Blockers: 0,
    idempotencyKey: key,
  });
}

async function release(service: ReleaseControlService, permissions = ["release:decide"]) {
  return service.recordFinalDecision({
    releaseCandidateId: "rc-software", candidateVersion: "2.4.0", decision: "RELEASED",
    actor: { identity: "release-owner@example.test", agentId: "AG31", permissions },
    rationale: "All independent gates passed", idempotencyKey: "decision-software-2.4.0",
  });
}

const rejectsCode = async (promise: Promise<unknown>, code: ReleaseControlError["code"]) => {
  await expect(promise).rejects.toEqual(expect.objectContaining({ code }));
};

describe("ReleaseControlService durable registry", () => {
  it("requires both AG23 and AG24 plus configured AG31 permission", async () => {
    const service = createService();
    await registerSoftware(service);
    await passGate(service, "AG23");
    await rejectsCode(release(service), "GATE_BYPASS");
    await passGate(service, "AG24");
    await rejectsCode(release(service, ["admin"]), "FORBIDDEN");
    const decided = await release(service);
    expect(decided.decisionStatus).toBe("RELEASED");
    expect(decided.requiredGates).toEqual(["AG23", "AG24"]);
  });

  it("requires AG07, applicable AG17, AG18, and AG26 for a course", async () => {
    const service = createService();
    const course = await service.registerCandidate({
      releaseCandidateId: "rc-course", candidateType: "COURSE", candidateVersion: "3.0.0",
      artifactReferences: [artifact("course-package", "3.0.0")],
      creator: { identity: "course-author@example.test", agentId: "AG09" }, assessmentApplicable: true,
      p0Blockers: 0, p1Blockers: 0, idempotencyKey: "register-course-3.0.0",
    });
    expect(course.requiredGates).toEqual(["AG07", "AG17", "AG18", "AG26"]);
  });

  it("rejects a different candidate version", async () => {
    const service = createService();
    await registerSoftware(service);
    await rejectsCode(service.recordGateEvidence({
      releaseCandidateId: "rc-software", candidateVersion: "2.4.1", gateAgent: "AG23", status: "PASSED",
      reviewer: { identity: "qa@example.test", agentId: "AG23" }, artifact: artifact("qa-report", "2.4.1"),
      p0Blockers: 0, p1Blockers: 0, idempotencyKey: "wrong-version",
    }), "VERSION_MISMATCH");
  });

  it("keeps append-only revisions immutable and makes exact retries idempotent", async () => {
    const service = createService();
    const original = await registerSoftware(service);
    expect(await registerSoftware(service)).toEqual(original);
    const reviewed = await passGate(service, "AG23");
    expect(Object.isFrozen(original)).toBe(true);
    expect(original.registryRevision).toBe(1);
    expect(reviewed.registryRevision).toBe(2);
    await passGate(service, "AG24");
    await release(service);
    await rejectsCode(passGate(service, "AG23", "post-decision-AG23"), "IMMUTABLE_RECORD");
  });

  it("fails closed when final-owner configuration is absent", async () => {
    const service = createService({ actorsBySubject: {} });
    await registerSoftware(service);
    await passGate(service, "AG23");
    await passGate(service, "AG24");
    await rejectsCode(release(service), "MISSING_DEPENDENCY");
  });
});
