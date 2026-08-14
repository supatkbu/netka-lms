import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { SkillTargetLevel } from "./skill-target-level.entity";

// Default target เมื่อ admin ยังไม่ได้ตั้งค่าไว้สำหรับคู่ (position, skill) นั้น — คง
// พฤติกรรมเดิมของระบบไว้ให้ใช้งานได้ทันที (ไม่ fabricate ตัวเลขที่ดูเหมือนวัดจริง)
// จนกว่า admin จะตั้งเป้าจริงต่อ role ผ่าน /skill-target-levels — ต้องยืนยันกับ HR
// ก่อนว่าค่านี้เหมาะสมหรือควรเป็นเท่าไหร่ (เดียวกับหมายเหตุ "กฎทางธุรกิจที่ต้องยืนยัน"
// ใน SkillGapService.calculateGapScore เดิม)
const DEFAULT_TARGET_LEVEL = 70;

@Injectable()
export class SkillTargetLevelService {
  constructor(@InjectRepository(SkillTargetLevel) private repo: Repository<SkillTargetLevel>) {}

  async upsert(position: string, skillName: string, targetLevel: number, setBy?: string): Promise<SkillTargetLevel> {
    const existing = await this.repo.findOneBy({ position, skillName });
    return this.repo.save({ ...existing, position, skillName, targetLevel, setBy });
  }

  list(position?: string): Promise<SkillTargetLevel[]> {
    return this.repo.find({ where: position ? { position } : {}, order: { position: "ASC", skillName: "ASC" } });
  }

  async remove(targetId: string): Promise<void> {
    await this.repo.delete({ targetId });
  }

  // Map skillName -> targetLevel สำหรับตำแหน่งเดียว — ใช้โดย
  // SkillGapService.recomputeForUser เพื่อเทียบ proficiency กับเป้าหมายจริงของ
  // ตำแหน่งคนนั้น (แทน DEFAULT_TARGET_LEVEL เมื่อ admin ตั้งไว้แล้ว)
  async targetsForPosition(position: string | undefined): Promise<Map<string, number>> {
    if (!position) return new Map();
    const rows = await this.repo.find({ where: { position } });
    return new Map(rows.map((r) => [r.skillName, r.targetLevel]));
  }

  getDefault(): number {
    return DEFAULT_TARGET_LEVEL;
  }
}
