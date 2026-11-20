import { buildRosterRows } from "./load-staff-roster.script";
import { StaffRosterService } from "./staff-roster.service";
import { findNearMatches, matchRoster, normalizePersonName, resolveDepartment, resolveOrgUnitId } from "./staff-roster.logic";

const people = [
  { nameEn: "Mr. Supat Taeng-on" },
  { nameEn: "Ms. Sasithorn Thongphanung" },
  { nameEn: "Mr. Nin Manmak" },
];

describe("staff roster name matching", () => {
  it("normalizes titles, case and punctuation", () => {
    expect(normalizePersonName("Mr. Supat Taeng-on")).toBe("supattaengon");
    expect(normalizePersonName("supat")).toBe("supat");
  });

  it("matches the exact name regardless of title and hyphen", () => {
    const m = matchRoster(people, "supat", "taeng-on");
    expect(m.kind).toBe("exact");
  });

  it("also matches when Keycloak delivers first/last swapped", () => {
    expect(matchRoster(people, "Manmak", "Nin").kind).toBe("exact");
  });

  it("does not auto-match a different spelling, but lists it as a near match", () => {
    expect(matchRoster(people, "Sasithorn", "Thongpanung").kind).toBe("none");
    expect(findNearMatches(people, "Sasithorn", "Thongpanung")).toHaveLength(1);
  });

  it("matches an account that carries the Thai name against the roster's Thai name", () => {
    const thai = [
      { nameEn: "Mr. Supat Taeng-On", nameTh: "นายสุพัฒน์ แตงอ่อน" },
      { nameEn: "Ms. Other Person", nameTh: "นางสาวอื่น คนอื่น" },
    ];
    const m = matchRoster(thai, "สุพัฒน์", "แตงอ่อน");
    expect(m.kind).toBe("exact");
    expect(m.kind === "exact" && m.entry.nameEn).toBe("Mr. Supat Taeng-On");
    expect(matchRoster(thai, "สุพัฒน์", "คนอื่น").kind).toBe("none");
  });

  it("returns none when first or last name is missing", () => {
    expect(matchRoster(people, "Supat", "").kind).toBe("none");
  });

  it("reports ambiguity instead of guessing", () => {
    const dup = [{ nameEn: "Mr. A B" }, { nameEn: "Ms. A B" }];
    expect(matchRoster(dup, "A", "B").kind).toBe("ambiguous");
  });
});

describe("department and org unit resolution", () => {
  it("maps roster departments to the app enum, leaving unknown ones to an admin", () => {
    expect(resolveDepartment("Sales & Business Development")).toBe("Sales&Business");
    expect(resolveDepartment("Professional Services")).toBe("Professional Service");
    expect(resolveDepartment("Finance")).toBe("Finance & Budgeting");
    expect(resolveDepartment("-")).toBeUndefined();
  });

  it("uses the team unit when the section has one, otherwise the department unit", () => {
    expect(resolveOrgUnitId("Research & Development", "AIOps, ESG & GRC")).toBe("aiops-esg-grc");
    expect(resolveOrgUnitId("Research & Development", "-")).toBe("rnd");
    expect(resolveOrgUnitId("Sales & Business Development", "Channel")).toBe("sales-bd");
    expect(resolveOrgUnitId("-", "IT Support")).toBe("it-support");
  });
});

describe("buildRosterRows", () => {
  it("links only confirmed supervisors that exist in the roster", () => {
    const { rows, warnings } = buildRosterRows([
      { empId: "1", nameEn: "Mr. Boss One", department: "Solution", section: "-", supervisorEn: "", supervisorConfirmed: false },
      { empId: "2", nameEn: "Ms. Staff Two", department: "Solution", section: "-", supervisorEn: "Mr. Boss One", supervisorConfirmed: true },
      { empId: "3", nameEn: "Ms. Staff Three", department: "Solution", section: "-", supervisorEn: "Mr. Missing Person", supervisorConfirmed: true },
      { empId: "4", nameEn: "Ms. Staff Four", department: "Solution", section: "-", supervisorEn: "Mr. Boss One", supervisorConfirmed: false },
    ]);
    expect(rows.find((r) => r.empId === "2")).toMatchObject({ supervisorEmpId: "1", supervisorConfirmed: true });
    expect(rows.find((r) => r.empId === "3")).toMatchObject({ supervisorEmpId: undefined, supervisorConfirmed: false });
    expect(rows.find((r) => r.empId === "4")).toMatchObject({ supervisorConfirmed: false });
    expect(warnings.some((w) => w.includes("Mr. Missing Person"))).toBe(true);
  });

  it("resolves a supervisor written in Thai against the English roster name", () => {
    expect(normalizePersonName("นายสุคณินท์ มั่นมาก")).toBe(normalizePersonName("สุคณินท์ มั่นมาก"));
    const { rows } = buildRosterRows([
      { empId: "1", nameEn: "Mr. Sukanin Manmak", nameTh: "นายสุคณินท์ มั่นมาก", department: "Research & Development" },
      { empId: "2", nameEn: "Ms. Staff Two", nameTh: "นางสาวสองทดสอบ ตัวอย่าง", department: "Professional Service", supervisorEn: "นายสุคณินท์ มั่นมาก", supervisorConfirmed: true },
    ]);
    expect(rows.find((r) => r.empId === "2")).toMatchObject({ supervisorEmpId: "1", supervisorConfirmed: true });
  });

  it("skips duplicate employee ids", () => {
    const { rows, warnings } = buildRosterRows([
      { empId: "1", nameEn: "Mr. A One", department: "Solution" },
      { empId: "1", nameEn: "Mr. A Dup", department: "Solution" },
    ]);
    expect(rows).toHaveLength(1);
    expect(warnings).toHaveLength(1);
  });
});

describe("StaffRosterService.autoClaimIfPending", () => {
  function setup(opts: { hasDept?: boolean; roster: any[]; kcUser?: any; existingMembership?: boolean }) {
    const roster = opts.roster;
    const saved: any = { dept: [], orgUnit: [], team: [] };
    const svc = new (StaffRosterService as any)(
      { find: async () => roster, save: async (e: any) => e },
      { findOneBy: async () => (opts.hasDept ? { userId: "u" } : null) },
      { findOneBy: async () => null, create: (x: any) => x, save: async (x: any) => saved.orgUnit.push(x) },
      { findOneBy: async () => ({ orgUnitId: "solution" }) },
      { findOneBy: async () => (opts.existingMembership ? { userId: "x" } : null), create: (x: any) => x, save: async (x: any) => saved.team.push(x) },
      { getUser: async () => opts.kcUser },
      { setUserDepartment: async (...a: any[]) => saved.dept.push(a) }
    ) as StaffRosterService;
    return { svc, saved };
  }
  const base = { empId: "2", nameEn: "Ms. Staff Two", department: "Solution", orgUnitId: "solution", position: "Presales", supervisorEmpId: "1", supervisorConfirmed: true };
  const boss = { empId: "1", nameEn: "Mr. Boss One", department: "Solution", orgUnitId: "solution", supervisorConfirmed: false, claimedUserId: "boss-kc" };

  it("does nothing for a user who is already set up and not in the roster", async () => {
    const { svc, saved } = setup({ hasDept: true, roster: [base], kcUser: { id: "u", firstName: "Someone", lastName: "Else" } });
    expect(await svc.autoClaimIfPending("u")).toEqual({ status: "already-set" });
    expect(saved.dept).toHaveLength(0);
    expect(saved.team).toHaveLength(0);
  });

  it("for an already set-up user only links the roster and supervisor, never department or org unit", async () => {
    const { svc, saved } = setup({
      hasDept: true,
      roster: [{ ...base }, { ...boss }],
      kcUser: { id: "u", firstName: "Staff", lastName: "Two", email: "staff.t@netkasystem.com" },
    });
    expect(await svc.autoClaimIfPending("u")).toEqual({ status: "already-set" });
    expect(saved.dept).toHaveLength(0);
    expect(saved.orgUnit).toHaveLength(0);
    expect(saved.team[0]).toMatchObject({ userId: "u", managerId: "boss-kc" });
  });

  it("claims on an exact match: department, org unit, supervisor", async () => {
    const { svc, saved } = setup({
      roster: [{ ...base }, { ...boss }],
      kcUser: { id: "u", firstName: "Staff", lastName: "Two", email: "staff.t@netkasystem.com" },
    });
    expect(await svc.autoClaimIfPending("u")).toEqual({ status: "claimed", empId: "2" });
    expect(saved.dept[0].slice(0, 3)).toEqual(["u", "Solution", "Presales"]);
    expect(saved.orgUnit[0]).toMatchObject({ userId: "u", orgUnitId: "solution" });
    expect(saved.team[0]).toMatchObject({ userId: "u", managerId: "boss-kc", managerDisplayName: "Mr. Boss One" });
  });

  it("never overwrites a supervisor an admin already set", async () => {
    const { svc, saved } = setup({
      roster: [{ ...base }, { ...boss }],
      kcUser: { id: "u", firstName: "Staff", lastName: "Two" },
      existingMembership: true,
    });
    await svc.autoClaimIfPending("u");
    expect(saved.team).toHaveLength(0);
  });

  it("does not guess when only a near spelling exists", async () => {
    const { svc, saved } = setup({ roster: [{ ...base }], kcUser: { id: "u", firstName: "Staf", lastName: "Two" } });
    expect(await svc.autoClaimIfPending("u")).toEqual({ status: "no-match", nearMatches: ["2"] });
    expect(saved.dept).toHaveLength(0);
  });

  it("leaves people without a mappable department to an admin", async () => {
    const { svc, saved } = setup({
      roster: [{ ...base, department: "-" }],
      kcUser: { id: "u", firstName: "Staff", lastName: "Two" },
    });
    expect(await svc.autoClaimIfPending("u")).toMatchObject({ status: "needs-admin", empId: "2" });
    expect(saved.dept).toHaveLength(0);
  });

  it("refuses to link a roster row already tied to another account", async () => {
    const { svc } = setup({
      roster: [{ ...base, claimedUserId: "someone-else" }],
      kcUser: { id: "u", firstName: "Staff", lastName: "Two" },
    });
    expect(await svc.autoClaimIfPending("u")).toEqual({ status: "conflict", empId: "2" });
  });
});
