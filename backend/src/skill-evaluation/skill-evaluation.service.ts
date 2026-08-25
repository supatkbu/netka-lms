import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { ManagerSkillEvaluation } from "./manager-skill-evaluation.entity";
import { TeamService } from "../team/team.service";
import { assertSkillSemantic, isKpiSemanticSkill } from "../competency/skill-semantics";

@Injectable()
export class SkillEvaluationService {
  constructor(
    @InjectRepository(ManagerSkillEvaluation) private repo: Repository<ManagerSkillEvaluation>,
    private team: TeamService
  ) {}

  // เฉพาะหัวหน้าจริงของ user คนนั้น (ดู TeamMembership) หรือ admin — เดียวกับ
  // SkillGapService.canViewSkillGap/ProfileService.canActOnBehalfOf
  async canEvaluate(callerId: string, callerRoles: string[], targetUserId: string): Promise<boolean> {
    if (callerRoles?.includes("admin")) return true;
    const membership = await this.team.getMembership(targetUserId);
    return !!membership && membership.managerId === callerId;
  }

  async canView(callerId: string, callerRoles: string[], targetUserId: string): Promise<boolean> {
    if (callerId === targetUserId) return true;
    return this.canEvaluate(callerId, callerRoles, targetUserId);
  }

  create(dto: {
    userId: string;
    evaluatorId: string;
    evaluatorDisplayName?: string;
    skillName: string;
    score: number;
    comment?: string;
  }): Promise<ManagerSkillEvaluation> {
    assertSkillSemantic(dto.skillName);
    return this.repo.save(this.repo.create(dto));
  }

  async listForUser(userId: string): Promise<ManagerSkillEvaluation[]> {
    const rows = await this.repo.find({ where: { userId }, order: { evaluatedAt: "DESC" } });
    return rows.filter((row) => !isKpiSemanticSkill(row.skillName));
  }

  // ค่าล่าสุดต่อ skill ของ user คนนี้ — ใช้เป็นหนึ่งใน input เข้าสูตรคำนวณ skill gap
  // (SkillGapService.recomputeForUser) เอาเฉพาะค่าล่าสุด ไม่ average ย้อนหลัง เพราะ
  // การประเมินคือภาพ ณ ปัจจุบัน ไม่ใช่ประวัติสะสม (ต่างจาก quiz/practical ที่นับทุก
  // ครั้งที่ทำ เพราะนั่นคือ "ทำได้จริงกี่ครั้ง" ส่วนนี้คือ "หัวหน้าเห็นว่าตอนนี้อยู่ระดับไหน")
  async latestBySkill(userId: string): Promise<Map<string, number>> {
    const rows = await this.listForUser(userId);
    const latest = new Map<string, number>();
    for (const r of rows) {
      if (!latest.has(r.skillName)) latest.set(r.skillName, r.score);
    }
    return latest;
  }
}
