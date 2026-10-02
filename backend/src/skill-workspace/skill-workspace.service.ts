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
import { SkillCourseOption, SkillEvidenceSourceService } from "./skill-evidence-source.service";
import { computeSkillScores, SkillScoreSummary, WorkspaceEvidence } from "./skill-score-policy";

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

  // "ต้องเรียนรู้อะไรเพิ่ม" สำหรับทักษะเดียว — คอร์สที่สร้างทักษะนี้ (Skill Mapping)
  // พร้อมสถานะของพนักงาน และคะแนนคาดการณ์ถ้าเรียนผ่านคอร์สนั้น คำนวณด้วยสูตรเดียว
  // กับนโยบายจริง (computeSkillScores) โดยเติมหลักฐาน "เรียนจบคอร์ส" สมมติเข้าไป —
  // ไม่มีนโยบาย = ไม่มีคะแนน/คาดการณ์ (fail closed) แต่ยังบอกคอร์สที่ควรเรียนได้
  async learningPlan(employeeId: string, skillName: string) {
    assertSkillSemantic(skillName);
    const [workspace, courses] = await Promise.all([
      this.getWorkspace(employeeId),
      this.evidenceSources?.coursesForSkill(employeeId, skillName) ?? Promise.resolve([] as SkillCourseOption[]),
    ]);
    const policy = workspace.policy;
    const current = workspace.scores?.skills.find((s) => s.skillName === skillName) ?? null;
    const project = (extra: SkillCourseOption[]): number | null => {
      if (!policy) return null;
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
        derived: true,
      }));
      const result = computeSkillScores([...workspace.evidence, ...synthetic], policy);
      return result.skills.find((s) => s.skillName === skillName)?.score ?? null;
    };
    const remaining = courses.filter((c) => c.status !== "passed");
    return {
      employeeId,
      skillName,
      verificationStatus: workspace.verificationStatus,
      unavailableReason: workspace.unavailableReason,
      passScore: policy?.passScore ?? null,
      isMustHave: policy?.mustHave.includes(skillName) ?? false,
      currentScore: current?.score ?? (policy ? 0 : null),
      managerScore: current?.managerScore ?? null,
      courses: courses.map((c) => ({ ...c, projectedScore: c.status === "passed" ? null : project([c]) })),
      projectedIfAllCompleted: remaining.length ? project(remaining) : null,
    };
  }

  // หลักฐานดิบทั้งหมด (บันทึกด้วยมือใน skill_evidence + อนุพันธ์จากผลสอบ/งานปฏิบัติ/
  // คอร์สที่เรียนจบ/ผลประเมินหัวหน้า) แสดงเสมอเพื่อการตรวจสอบ แต่ "คะแนนรวม" จะคำนวณ
  // เฉพาะเมื่อแผนกของพนักงานมีนโยบายใน department_skill_rules ที่แอดมินบันทึก (=อนุมัติ)
  // แล้วเท่านั้น — ไม่มีนโยบาย = UNVERIFIED ไม่สร้างคะแนนขึ้นเอง
  async getWorkspace(employeeId: string) {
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
    const rule = department ? await this.getRule(department) : null;
    const base = { employeeId, department, evidence, history, isMock: false };
    if (!rule) {
      return {
        ...base,
        verificationStatus: "UNVERIFIED" as const,
        policy: null,
        scores: null as SkillScoreSummary | null,
        unavailableReason: department
          ? `แผนก ${department} ยังไม่มีนโยบายรวมคะแนนที่แอดมินอนุมัติ (ตั้งค่าได้ที่แท็บ "นโยบายรายแผนก")`
          : "พนักงานคนนี้ยังไม่มีแผนกในระบบ จึงยังใช้นโยบายรวมคะแนนไม่ได้",
      };
    }
    const policy = {
      department: rule.department,
      passScore: rule.passScore,
      requiredCovered: rule.requiredCovered,
      reassessMonths: rule.reassessMonths,
      managerWeight: rule.managerWeight,
      mustHave: (rule.mustHave ?? []).filter((skill) => skill && !isKpiSemanticSkill(skill)),
    };
    return {
      ...base,
      verificationStatus: "POLICY_APPLIED" as const,
      policy: { ...policy, approvedBy: rule.updatedBy ?? rule.createdBy ?? null, approvedAt: rule.updatedAt },
      scores: computeSkillScores(evidence, policy),
      unavailableReason: undefined,
    };
  }
}
