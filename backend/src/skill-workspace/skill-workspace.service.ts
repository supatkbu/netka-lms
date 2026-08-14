import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { SkillEvidence } from "./skill-evidence.entity";
import { SkillHistory } from "./skill-history.entity";
import { DepartmentSkillRule } from "./department-skill-rule.entity";
import { TeamService } from "../team/team.service";

@Injectable()
export class SkillWorkspaceService {
  constructor(
    @InjectRepository(SkillEvidence) private evidenceRepo: Repository<SkillEvidence>,
    @InjectRepository(SkillHistory) private historyRepo: Repository<SkillHistory>,
    @InjectRepository(DepartmentSkillRule) private ruleRepo: Repository<DepartmentSkillRule>,
    private team: TeamService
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
    if (callerRoles?.includes("executive")) return true; // ภาพรวมองค์กรเท่านั้น ไม่ใช่ราย
    // บุคคลแบบละเอียด — การจำกัดขอบเขตจริงเป็นหน้าที่ของหน้าที่เรียก endpoint นี้
    // (ยังไม่มีหน้า executive ใช้ endpoint นี้โดยตรงในตอนนี้)
    return this.canManageEvidence(callerId, callerRoles, targetEmployeeId);
  }

  listEvidence(employeeId: string): Promise<SkillEvidence[]> {
    return this.evidenceRepo.find({ where: { employeeId }, order: { occurredAt: "DESC" } });
  }

  addEvidence(dto: Partial<SkillEvidence> & { employeeId: string; skillName: string }): Promise<SkillEvidence> {
    return this.evidenceRepo.save(this.evidenceRepo.create(dto));
  }

  listHistory(employeeId: string): Promise<SkillHistory[]> {
    return this.historyRepo.find({ where: { employeeId }, order: { changedAt: "DESC" } });
  }

  recordHistory(employeeId: string, skillName: string, score: number, reason?: string): Promise<SkillHistory> {
    return this.historyRepo.save(this.historyRepo.create({ employeeId, skillName, score, reason }));
  }

  listRules(): Promise<DepartmentSkillRule[]> {
    return this.ruleRepo.find({ order: { department: "ASC" } });
  }

  getRule(department: string): Promise<DepartmentSkillRule | null> {
    return this.ruleRepo.findOneBy({ department });
  }

  async upsertRule(
    department: string,
    dto: Partial<DepartmentSkillRule>,
    adminId?: string
  ): Promise<DepartmentSkillRule> {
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

  // Aggregate read สำหรับหน้า /admin/skill-workspace — คืนทั้ง evidence/history
  // จริง (มักว่างเปล่าตอนนี้) พร้อม flag isMock ให้ frontend ตัดสินใจเอง ว่าต้อง
  // fallback ไป lib/skills/mock.ts หรือไม่ (แทนที่จะให้ backend เดาแทน)
  async getWorkspace(employeeId: string) {
    const [evidence, history] = await Promise.all([this.listEvidence(employeeId), this.listHistory(employeeId)]);
    return { employeeId, evidence, history, isMock: evidence.length === 0 };
  }
}
