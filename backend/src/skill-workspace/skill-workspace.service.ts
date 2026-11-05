import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { SkillEvidence } from "./skill-evidence.entity";
import { SkillHistory } from "./skill-history.entity";
import { DepartmentSkillRule } from "./department-skill-rule.entity";
import { TeamService } from "../team/team.service";
import { SkillEvaluationService } from "../skill-evaluation/skill-evaluation.service";
import { assertSkillSemantic, isKpiSemanticSkill } from "../competency/skill-semantics";
import { DepartmentService } from "../department/department.service";
import { CourseSkillEntry, LearnedCourse, SkillCourseOption, SkillEvidenceSourceService } from "./skill-evidence-source.service";
import {
  buildProfile,
  computeSkillLevels,
  courseLevelNumber,
  learningLevelFor,
  ProfileSkill,
  SkillLevelSummary,
  SkillPolicy,
  WorkspaceEvidence,
} from "./skill-score-policy";

export type WorkspaceViewer = { callerId?: string; callerRoles?: string[] };

// พนักงานดูของตัวเอง (ไม่ใช่ admin/หัวหน้า) จะเห็นระดับทักษะหลังหัวหน้าประเมินรอบแรก
// แล้วเท่านั้น — ตามข้อเสนอออกแบบ "เปิดให้พนักงานเห็นหลังหัวหน้าประเมินรอบแรก"
// ก่อนหน้านั้นยังเห็นโปรไฟล์ทักษะ (ชื่อทักษะ + ระดับเป้าหมาย) และคอร์สที่ควรเรียน
export const SELF_VIEW_PENDING_REASON = "ระดับทักษะของคุณจะแสดงหลังหัวหน้าประเมินทักษะรอบแรก — ระหว่างนี้ดูทักษะที่ต้องมีและคอร์สที่ควรเรียนได้";

// นโยบายที่ใช้เมื่อแผนกยังไม่มี department_skill_rules แต่ตำแหน่งมี Target Level แล้ว —
// ไม่มีทักษะบังคับของแผนก (mustHave ว่าง, requiredCovered 0) ความพร้อมจึงวัดจากทักษะ
// ตำแหน่ง + Core; ช่วงนับหลักฐาน 12 เดือนเท่าค่า default ของ department_skill_rules
export const POSITION_ONLY_POLICY: Omit<SkillPolicy, "department"> = {
  passScore: 65,
  requiredCovered: 0,
  reassessMonths: 12,
  managerWeight: 40,
  mustHave: [],
};

@Injectable()
export class SkillWorkspaceService {
  private readonly logger = new Logger(SkillWorkspaceService.name);

  constructor(
    @InjectRepository(SkillEvidence) private evidenceRepo: Repository<SkillEvidence>,
    @InjectRepository(SkillHistory) private historyRepo: Repository<SkillHistory>,
    @InjectRepository(DepartmentSkillRule) private ruleRepo: Repository<DepartmentSkillRule>,
    private team: TeamService,
    private evaluations?: SkillEvaluationService,
    private evidenceSources?: SkillEvidenceSourceService,
    private departments?: DepartmentService
  ) {}

  // เหมือน SkillEvaluationService.canEvaluate/canView (skill-evaluation/skill-evaluation.service.ts)
  // — หัวหน้าจริงของ user คนนั้น (TeamMembership) หรือ admin เท่านั้นที่ "จัดการทีม"
  // ได้; executive ไม่มี TeamMembership ผูกกับใครโดยตรง จึงได้แค่ภาพรวม ไม่ใช่ราย
  // บุคคล (ดู getWorkspace ด้านล่าง — ยังไม่มีหน้า executive จริงเรียกใช้ท่อนนี้ในตอนนี้
  // เตรียมไว้สำหรับตอนต่อยอด)
  async canManageEvidence(callerId: string, callerRoles: string[], targetEmployeeId: string): Promise<boolean> {
    if (callerRoles?.includes("admin")) return true;
    const membership = await this.team.getMembership(targetEmployeeId);
    return !!membership && membership.managerId === callerId;
  }

  async canView(callerId: string, callerRoles: string[], targetEmployeeId: string): Promise<boolean> {
    if (callerId === targetEmployeeId) return true; // skill.view_own
    return this.canManageEvidence(callerId, callerRoles, targetEmployeeId);
  }

  async listEvidence(employeeId: string): Promise<SkillEvidence[]> {
    const rows = await this.evidenceRepo.find({ where: { employeeId }, order: { occurredAt: "DESC" } });
    return rows.filter((row) => !isKpiSemanticSkill(row.skillName));
  }

  addEvidence(dto: Partial<SkillEvidence> & { employeeId: string; skillName: string }): Promise<SkillEvidence> {
    assertSkillSemantic(dto.skillName);
    return this.evidenceRepo.save(this.evidenceRepo.create(dto));
  }

  // history จริงจากตาราง skill_history (เขียนผ่าน recordAssessment ด้านล่าง) ยัง
  // ว่างเปล่าในทางปฏิบัติ เพราะจุดเดียวที่หัวหน้าใช้ประเมินทักษะจริงในระบบ
  // (/manager/members, Workflow 21) เรียก POST /skill-evaluations ตรง ไม่ผ่าน
  // skill-workspace controller เลย จึงไม่เคยเขียนเข้าตารางนี้ — ผสม
  // manager_skill_evaluations เข้ามาที่นี่ตอนอ่าน เพื่อให้ Admin เห็นผลประเมินจริงที่
  // มีอยู่แล้วในระบบ โดยไม่ต้องรอให้ทุกจุดเขียนย้อนเข้าตารางเดียวกัน
  async listHistory(employeeId: string): Promise<SkillHistory[]> {
    const [rows, evaluationRows] = await Promise.all([
      this.historyRepo.find({ where: { employeeId }, order: { changedAt: "DESC" } }),
      this.evaluations?.listForUser(employeeId) ?? Promise.resolve([]),
    ]);
    const fromEvaluations = evaluationRows.map((ev) => ({
      historyId: ev.evaluationId,
      employeeId: ev.userId,
      skillName: ev.skillName,
      score: Math.round(ev.score),
      reason: ev.comment ? `manager_assessment: ${ev.comment}` : "manager_assessment",
      changedAt: ev.evaluatedAt,
    })) as SkillHistory[];
    return [...rows, ...fromEvaluations]
      .filter((row) => !isKpiSemanticSkill(row.skillName))
      .sort((a, b) => new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime());
  }

  recordHistory(employeeId: string, skillName: string, score: number, reason?: string): Promise<SkillHistory> {
    assertSkillSemantic(skillName);
    return this.historyRepo.save(this.historyRepo.create({ employeeId, skillName, score, reason }));
  }

  async listRules(): Promise<DepartmentSkillRule[]> {
    const rows = await this.ruleRepo.find({ order: { department: "ASC" } });
    return rows.map((row) => ({ ...row, mustHave: (row.mustHave ?? []).filter((skill) => !isKpiSemanticSkill(skill)) }));
  }

  // ลบนโยบายของแผนก = ถอนการอนุมัติ — หน้า Skill Workspace กลับไปไม่แสดงคะแนนรวม
  // ของพนักงานแผนกนั้นทันที (fail closed) หลักฐานดิบไม่ถูกลบ
  async deleteRule(department: string, adminId?: string): Promise<{ deleted: boolean }> {
    const result = await this.ruleRepo.delete({ department });
    const deleted = (result.affected ?? 0) > 0;
    if (deleted) this.logger.log(`policy revoked department=${department} by=${adminId ?? "unknown"}`);
    return { deleted };
  }

  getRule(department: string): Promise<DepartmentSkillRule | null> {
    return this.ruleRepo.findOneBy({ department });
  }

  async upsertRule(
    department: string,
    dto: Partial<DepartmentSkillRule>,
    adminId?: string
  ): Promise<DepartmentSkillRule> {
    if (!department?.trim()) throw new BadRequestException("department is required");
    for (const skillName of dto.mustHave ?? []) {
      assertSkillSemantic(skillName);
    }
    const existing = await this.ruleRepo.findOneBy({ department });
    const merged = this.ruleRepo.create({
      ...existing,
      ...dto,
      department,
      updatedBy: adminId,
      createdBy: existing?.createdBy ?? adminId,
    });
    const saved = await this.ruleRepo.save(merged);
    this.logger.log(
      `policy approved department=${department} by=${adminId ?? "unknown"} pass=${saved.passScore} covered=${saved.requiredCovered} months=${saved.reassessMonths} managerWeight=${saved.managerWeight} mustHave=${(saved.mustHave ?? []).length}`
    );
    return saved;
  }

  private isSelfOnlyViewer(employeeId: string, viewer?: WorkspaceViewer): boolean {
    if (!viewer?.callerId || viewer.callerId !== employeeId) return false;
    return !(viewer.callerRoles ?? []).includes("admin");
  }

  // "ต้องเรียนรู้อะไรเพิ่ม" สำหรับทักษะเดียว — คอร์สที่สร้างทักษะนี้ (Skill Mapping)
  // พร้อมสถานะของพนักงาน และระดับคาดการณ์ถ้าเรียนผ่านคอร์สนั้น คำนวณด้วยกติกาเดียวกับ
  // ระดับจริง (computeSkillLevels) โดยเติมหลักฐาน "เรียนจบคอร์ส" สมมติเข้าไป — ไม่มี
  // นโยบาย/ยังไม่เปิดให้พนักงานเห็นระดับ = ไม่มีระดับ แต่ยังบอกคอร์สที่ควรเรียนได้
  async learningPlan(employeeId: string, skillName: string, viewer?: WorkspaceViewer) {
    assertSkillSemantic(skillName);
    const [workspace, courses] = await Promise.all([
      this.getWorkspace(employeeId, viewer),
      this.evidenceSources?.coursesForSkill(employeeId, skillName) ?? Promise.resolve([] as SkillCourseOption[]),
    ]);
    const policy = workspace.policy;
    const levelsVisible = !!workspace.scores && !!policy;
    const current = workspace.scores?.skills.find((s) => s.skillName === skillName) ?? null;
    const profileSkill = workspace.profileSkills.find((p) => p.skillName === skillName) ?? null;
    const profile: ProfileSkill[] = profileSkill ? [profileSkill] : [];
    const project = (extra: SkillCourseOption[]): number | null => {
      if (!levelsVisible || !policy) return null;
      const now = new Date().toISOString();
      const synthetic: WorkspaceEvidence[] = extra.map((c) => ({
        evidenceId: `projected:${c.courseId}:${skillName}`,
        employeeId,
        skillName,
        source: "course",
        label: c.title,
        score: 100,
        weight: c.weight,
        occurredAt: now,
        courseLevel: c.level,
        derived: true,
      }));
      const evidence = [...workspace.evidence.filter((e) => e.skillName === skillName), ...synthetic];
      return computeSkillLevels(evidence, policy, profile).skills.find((s) => s.skillName === skillName)?.level ?? null;
    };
    const remaining = courses.filter((c) => c.status !== "passed");
    return {
      employeeId,
      skillName,
      verificationStatus: workspace.verificationStatus,
      unavailableReason: workspace.unavailableReason,
      targetLevel: profileSkill?.targetLevel ?? null,
      isMustHave: policy?.mustHave.includes(skillName) ?? false,
      layer: profileSkill?.layer ?? null,
      currentLevel: levelsVisible ? current?.level ?? 0 : null,
      managerLevel: levelsVisible ? current?.managerLevel ?? null : null,
      courses: courses
        .map((c) => ({ ...c, levelNumber: courseLevelNumber(c.level), projectedLevel: c.status === "passed" ? null : project([c]) }))
        .sort((a, b) => a.levelNumber - b.levelNumber || b.weight - a.weight),
      projectedIfAllCompleted: remaining.length ? project(remaining) : null,
    };
  }

  // การเรียน ↔ ทักษะ ของพนักงานหนึ่งคน: เรียนอะไรไปแล้ว (และแต่ละคอร์สให้ทักษะอะไร),
  // ได้ทักษะอะไรจากคอร์สที่ผ่านแล้ว, และทักษะในโปรไฟล์ที่ยังไม่ถึงเป้า + คอร์สที่ช่วยได้
  // ระดับแสดงเฉพาะเมื่อ getWorkspace แสดงได้ (นโยบายแผนก / พนักงานดูของตัวเอง)
  async learningMap(employeeId: string, viewer?: WorkspaceViewer) {
    const [ws, learned, catalog] = await Promise.all([
      this.getWorkspace(employeeId, viewer),
      this.evidenceSources?.learnedCourses(employeeId) ?? Promise.resolve([] as LearnedCourse[]),
      this.evidenceSources?.courseSkillCatalog({ publishedOnly: true }) ?? Promise.resolve([] as CourseSkillEntry[]),
    ]);
    const levelsVisible = !!ws.scores;
    const levelOf = new Map((ws.scores?.skills ?? []).map((s) => [s.skillName, s]));
    const statusByCourse = new Map(learned.map((c) => [c.courseId, c.status]));

    const gained = new Map<string, string[]>();
    for (const c of learned.filter((c) => c.status === "passed")) {
      for (const g of c.skills) gained.set(g.skillName, [...(gained.get(g.skillName) ?? []), c.title]);
    }
    const skillsGained = [...gained.entries()]
      .map(([skillName, fromCourses]) => ({ skillName, fromCourses, level: levelsVisible ? levelOf.get(skillName)?.level ?? 0 : null }))
      .sort((a, b) => a.skillName.localeCompare(b.skillName));

    const coursesFor = (skillName: string) =>
      catalog
        .filter((c) => c.skills.some((g) => g.skillName === skillName))
        .map((c) => ({
          courseId: c.courseId,
          title: c.title,
          level: c.level,
          hours: c.hours,
          via: c.skills.find((g) => g.skillName === skillName)!.via,
          status: (statusByCourse.get(c.courseId) ?? "not-enrolled") as LearnedCourse["status"] | "not-enrolled",
        }))
        .sort((a, b) => courseLevelNumber(a.level) - courseLevelNumber(b.level) || a.title.localeCompare(b.title));

    const missing = ws.profileSkills
      .map((p) => ({ profile: p, level: levelOf.get(p.skillName) }))
      .filter(({ level }) => !levelsVisible || !level?.passed)
      .map(({ profile, level }) => ({
        skillName: profile.skillName,
        layer: profile.layer,
        targetLevel: profile.targetLevel,
        level: levelsVisible ? level?.level ?? 0 : null,
        courses: coursesFor(profile.skillName),
      }));

    // ผลการเรียนรายทักษะ (คอร์ส/แบบทดสอบ/งานปฏิบัติ ไม่รวมผลประเมินหัวหน้า) สำหรับ
    // เรดาร์ "ผลการเรียน" — คำนวณได้แม้ไม่มีนโยบายแผนก เพราะเป็นระดับจากการเรียนล้วน
    // (สูงสุด L3) ไม่ใช่ผลรวมตามนโยบาย; พนักงานที่ดูของตัวเองก่อนหัวหน้าประเมินรอบแรก
    // ยังไม่เห็นระดับ (กติกาเดียวกับ getWorkspace)
    const selfPending = ws.unavailableReason === SELF_VIEW_PENDING_REASON;
    const learningRows = new Map<string, WorkspaceEvidence[]>();
    for (const e of ws.evidence) {
      if (e.source === "manager") continue;
      learningRows.set(e.skillName, [...(learningRows.get(e.skillName) ?? []), e]);
    }
    const targetOf = new Map(ws.profileSkills.map((p) => [p.skillName, p.targetLevel]));
    const learnedSkills = [...learningRows.entries()]
      .map(([skillName, rows]) => {
        const learning = learningLevelFor(rows);
        return {
          skillName,
          learningLevel: selfPending ? null : learning.level,
          level: levelsVisible ? levelOf.get(skillName)?.level ?? learning.level : null,
          targetLevel: targetOf.get(skillName) ?? null,
          signals: selfPending ? {} : learning.signals,
          sources: [...new Set(rows.map((r) => r.label))],
        };
      })
      .sort((a, b) => (b.learningLevel ?? 0) - (a.learningLevel ?? 0) || a.skillName.localeCompare(b.skillName));

    return {
      employeeId,
      department: ws.department,
      levelsVisible,
      unavailableReason: ws.unavailableReason,
      learnedSkills,
      courses: learned,
      skillsGained,
      missing,
    };
  }

  courseSkillCatalog() {
    return this.evidenceSources?.courseSkillCatalog({ publishedOnly: true }) ?? Promise.resolve([] as CourseSkillEntry[]);
  }

  // หลักฐานดิบทั้งหมด (บันทึกด้วยมือใน skill_evidence + อนุพันธ์จากผลสอบ/งานปฏิบัติ/
  // คอร์สที่เรียนจบ/ผลประเมินหัวหน้า) แสดงเสมอเพื่อการตรวจสอบ แต่ "ระดับทักษะ" จะคำนวณ
  // เฉพาะเมื่อแผนกของพนักงานมีนโยบายใน department_skill_rules ที่แอดมินบันทึก (=อนุมัติ)
  // แล้วเท่านั้น — ไม่มีนโยบาย = UNVERIFIED ไม่สร้างระดับขึ้นเอง
  async getWorkspace(employeeId: string, viewer?: WorkspaceViewer) {
    const [stored, derived, history, userDept] = await Promise.all([
      this.listEvidence(employeeId),
      this.evidenceSources?.deriveForUser(employeeId) ?? Promise.resolve([] as WorkspaceEvidence[]),
      this.listHistory(employeeId),
      this.departments?.getUserDepartment(employeeId) ?? Promise.resolve(null),
    ]);
    const evidence: WorkspaceEvidence[] = [
      ...stored.map((e) => ({
        evidenceId: e.evidenceId,
        employeeId: e.employeeId,
        skillName: e.skillName,
        source: e.source,
        label: e.label,
        score: e.score,
        weight: e.weight,
        occurredAt: new Date(e.occurredAt).toISOString(),
        refType: e.refType,
        refId: e.refId,
        derived: false,
      })),
      ...derived,
    ].sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());

    const department = userDept?.department ?? null;
    const position = userDept?.position ?? null;
    const rule = department ? await this.getRule(department) : null;
    const base = { employeeId, department, position, evidence, history, isMock: false };
    const context = (await this.evidenceSources?.profileContext?.(employeeId, position)) ?? { isManager: false, positionTargets: new Map<string, number>() };
    // ไม่มีนโยบายแผนก แต่ตำแหน่งมี Target Level ที่แอดมินตั้งไว้ (skill_target_levels) →
    // คิดระดับตามทักษะของตำแหน่งได้เลย (ไม่มี mustHave ของแผนก) — พนักงานต้องมีทักษะ
    // ตรงตามตำแหน่งของตัวเอง; ไม่มีทั้งสองอย่าง = UNVERIFIED เหมือนเดิม
    if (!rule && context.positionTargets.size === 0) {
      return {
        ...base,
        verificationStatus: "UNVERIFIED" as const,
        policySource: null as "department" | "position" | null,
        policy: null as (SkillPolicy & { approvedBy: string | null; approvedAt: Date | null }) | null,
        profileSkills: [] as ProfileSkill[],
        scores: null as SkillLevelSummary | null,
        unavailableReason: department
          ? `แผนก ${department} ยังไม่มีนโยบายทักษะที่แอดมินอนุมัติ และตำแหน่ง${position ? ` ${position}` : ""}ยังไม่มีทักษะที่กำหนด (ตั้งค่าได้ที่แท็บ "นโยบายรายแผนก" หรือ "ตั้ง Target Level ทักษะ")`
          : position
          ? `ตำแหน่ง ${position} ยังไม่มีทักษะที่กำหนด และพนักงานคนนี้ยังไม่มีแผนกในระบบ`
          : "พนักงานคนนี้ยังไม่มีแผนกและตำแหน่งในระบบ จึงยังคิดระดับทักษะไม่ได้",
      };
    }
    const policySource: "department" | "position" = rule ? "department" : "position";
    const policy: SkillPolicy = rule
      ? {
          department: rule.department,
          passScore: rule.passScore,
          requiredCovered: rule.requiredCovered,
          reassessMonths: rule.reassessMonths,
          managerWeight: rule.managerWeight,
          mustHave: (rule.mustHave ?? []).filter((skill) => skill && !isKpiSemanticSkill(skill)),
        }
      : { ...POSITION_ONLY_POLICY, department: department ?? "" };
    const profileSkills = buildProfile(policy, context);
    const applied = rule
      ? { ...policy, approvedBy: rule.updatedBy ?? rule.createdBy ?? null, approvedAt: rule.updatedAt as Date | null }
      : { ...policy, approvedBy: null, approvedAt: null as Date | null };

    if (this.isSelfOnlyViewer(employeeId, viewer) && !evidence.some((e) => e.source === "manager")) {
      return {
        ...base,
        verificationStatus: "UNVERIFIED" as const,
        policySource,
        policy: applied,
        profileSkills,
        scores: null as SkillLevelSummary | null,
        unavailableReason: SELF_VIEW_PENDING_REASON,
      };
    }
    return {
      ...base,
      verificationStatus: "POLICY_APPLIED" as const,
      policySource,
      policy: applied,
      profileSkills,
      scores: computeSkillLevels(evidence, policy, profileSkills),
      unavailableReason: undefined,
    };
  }

  // หัวหน้างาน: ระดับทักษะของลูกทีมทุกคน (heatmap สมาชิก × ทักษะ) — เฉพาะลูกทีมจริงของ
  // ผู้เรียก (TeamMembership.managerId) admin ระบุ managerId ของใครก็ได้
  async teamOverview(managerId: string) {
    const members = await this.team.listTeam(managerId);
    const rows = await Promise.all(
      members.map(async (m) => {
        const ws = await this.getWorkspace(m.userId);
        return {
          userId: m.userId,
          userDisplayName: m.userDisplayName ?? m.userId,
          department: ws.department,
          position: ws.position,
          verificationStatus: ws.verificationStatus,
          unavailableReason: ws.unavailableReason,
          ready: ws.scores?.ready ?? null,
          skills: (ws.scores?.skills ?? [])
            .filter((s) => s.layer !== null)
            .map((s) => ({ skillName: s.skillName, layer: s.layer, level: s.level, targetLevel: s.targetLevel, passed: s.passed, stale: s.stale, basis: s.basis })),
        };
      })
    );
    return rows.sort((a, b) => a.userDisplayName.localeCompare(b.userDisplayName));
  }

  // หัวหน้าแผนก/ผู้บริหาร: ภาพรวมแผนก ไม่เปิดระดับรายบุคคล — ต่อทักษะ: กี่คนถึงเป้า,
  // กี่คนถึง L3 ขึ้นไป และ "ทักษะเสี่ยง" = มีคนถึง L3 ไม่เกิน 1 คน (แผนกเล็ก 2–10 คน
  // ถ้าคนเดียวที่ทำได้ลาออก/ลา งานหยุดทันที)
  async departmentOverview(department: string) {
    const rule = await this.getRule(department);
    const members = ((await this.departments?.listAllUserDepartments()) ?? []).filter((d) => d.department === department);
    if (!rule) return { department, policyApproved: false, memberCount: members.length, assessedCount: 0, skills: [] };
    const workspaces = await Promise.all(members.map((m) => this.getWorkspace(m.userId)));
    const bySkill = new Map<string, { skillName: string; layer: string | null; targetLevel: number | null; atTarget: number; atL3: number; withEvidence: number }>();
    let assessedCount = 0;
    for (const ws of workspaces) {
      if (ws.evidence.some((e) => e.source === "manager")) assessedCount++;
      for (const s of ws.scores?.skills ?? []) {
        if (s.layer !== "department" && s.layer !== "core" && s.layer !== "role") continue;
        const cur = bySkill.get(s.skillName) ?? { skillName: s.skillName, layer: s.layer, targetLevel: s.targetLevel, atTarget: 0, atL3: 0, withEvidence: 0 };
        if (s.passed) cur.atTarget++;
        if (s.level >= 3) cur.atL3++;
        if (s.evidenceCount > 0) cur.withEvidence++;
        bySkill.set(s.skillName, cur);
      }
    }
    const order: Record<string, number> = { department: 0, role: 1, core: 2 };
    const skills = [...bySkill.values()]
      .map((s) => ({ ...s, atRisk: s.layer !== "core" && s.atL3 <= 1 }))
      .sort((a, b) => (order[a.layer ?? ""] ?? 3) - (order[b.layer ?? ""] ?? 3) || a.skillName.localeCompare(b.skillName));
    return { department, policyApproved: true, memberCount: members.length, assessedCount, skills };
  }
}
