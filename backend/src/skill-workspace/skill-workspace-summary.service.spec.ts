import { SkillWorkspaceSummaryService } from "./skill-workspace-summary.service";

const level = (skillName: string, layer: string | null, lv: number, target: number | null, basis = "learning") => ({
  skillName,
  layer,
  level: lv,
  targetLevel: target,
  passed: target !== null && lv >= target,
  basis,
});

describe("SkillWorkspaceSummaryService", () => {
  const users = [
    { id: "u-ok", username: "ok", firstName: "สมชาย", lastName: "ใจดี", enabled: true },
    { id: "u-nodept", username: "nodept", enabled: true },
    { id: "u-nopolicy", username: "nopolicy", enabled: true },
    { id: "u-disabled", username: "gone", enabled: false },
    { id: "28cde71b-c2d6-417a-a91f-014b1b6b695d", username: "admin-test", enabled: true },
  ];
  const workspaces: Record<string, any> = {
    "u-ok": {
      department: "Project Delivery",
      position: "Engineer",
      evidence: [{}, {}],
      verificationStatus: "POLICY_APPLIED",
      scores: {
        ready: false,
        mustHaveMissing: ["Risk"],
        skills: [level("Scope", "department", 3, 3, "manager"), level("Risk", "department", 1, 3), level("Extra", null, 2, null)],
      },
    },
    "u-nodept": { department: null, position: null, evidence: [], verificationStatus: "UNVERIFIED", scores: null, unavailableReason: "no dept" },
    "u-nopolicy": { department: "Marketing", position: null, evidence: [], verificationStatus: "UNVERIFIED", scores: null, unavailableReason: "no policy" },
  };
  const workspace = { getWorkspace: jest.fn((id: string) => Promise.resolve(workspaces[id])) };
  const keycloak = { listAllUsers: jest.fn(() => Promise.resolve(users)) };
  const service = new SkillWorkspaceSummaryService(workspace as any, keycloak as any);

  it("lists every enabled, non-excluded user with a status explaining missing levels", async () => {
    const res = await service.summary();
    expect(res.rows.map((r) => r.userId).sort()).toEqual(["u-nodept", "u-nopolicy", "u-ok"]);
    expect(res.totals).toEqual({ employees: 3, ok: 1, noDepartment: 1, noPolicy: 1, ready: 0 });
    expect(res.departmentsWithoutPolicy).toEqual(["Marketing"]);
    expect(res.rows.find((r) => r.userId === "u-nodept")).toMatchObject({ status: "no_department", reason: "no dept", ready: null });
  });

  it("summarises profile skills only (not off-profile evidence) for users with a policy", async () => {
    const ok = (await service.summary()).rows.find((r) => r.userId === "u-ok")!;
    expect(ok).toMatchObject({ name: "สมชาย ใจดี", status: "ok", atTarget: 1, profileSize: 2, avgLevel: 2, managerAssessed: true, mustHaveMissing: ["Risk"], missingSkills: ["Risk"] });
    expect(ok.skills).toHaveLength(3);
  });

  it("builds the workbook sheets", async () => {
    const wb = await service.buildWorkbook();
    expect(wb.worksheets.map((w) => w.name)).toEqual(["สรุปรายคน", "ระดับรายทักษะ", "คอร์สที่เรียน"]);
    expect(wb.getWorksheet("สรุปรายคน")!.rowCount).toBe(4);
    expect(wb.getWorksheet("ระดับรายทักษะ")!.rowCount).toBe(4);
  });
});
