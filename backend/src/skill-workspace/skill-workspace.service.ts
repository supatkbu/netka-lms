import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { SkillEvidence } from "./skill-evidence.entity";
import { SkillHistory } from "./skill-history.entity";
import { DepartmentSkillRule } from "./department-skill-rule.entity";
import { TeamService } from "../team/team.service";
import { SkillEvaluationService } from "../skill-evaluation/skill-evaluation.service";
import { assertSkillSemantic, isKpiSemanticSkill } from "../competency/skill-semantics";

@Injectable()
export class SkillWorkspaceService {
  constructor(
    @InjectRepository(SkillEvidence) private evidenceRepo: Repository<SkillEvidence>,
    @InjectRepository(SkillHistory) private historyRepo: Repository<SkillHistory>,
    @InjectRepository(DepartmentSkillRule) private ruleRepo: Repository<DepartmentSkillRule>,
    private team: TeamService,
    private evaluations?: SkillEvaluationService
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

  getRule(department: string): Promise<DepartmentSkillRule | null> {
    return this.ruleRepo.findOneBy({ department });
  }

  async upsertRule(
    department: string,
    dto: Partial<DepartmentSkillRule>,
    adminId?: string
  ): Promise<DepartmentSkillRule> {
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
    return this.ruleRepo.save(merged);
  }

  // Raw evidence/history remain visible for audit, but no employee score is
  // inferred. The response is explicitly UNVERIFIED until AG25 certification
  // and an approved aggregation policy are available.
  async getWorkspace(employeeId: string) {
    const [evidence, history] = await Promise.all([this.listEvidence(employeeId), this.listHistory(employeeId)]);
    return {
      employeeId,
      evidence,
      history,
      isMock: false,
      verificationStatus: "UNVERIFIED" as const,
      unavailableReason: "No AG25-certified evidence aggregation policy is configured.",
    };
  }
}
