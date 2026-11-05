import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { DepartmentService } from "../department/department.service";
import { Department } from "../department/departments";
import { SkillTargetLevel } from "../skill-gap/skill-target-level.entity";
import { CourseSkillWeight } from "../skill-mapping/course-skill-weight.entity";
import { Enrollment } from "../enrollments/enrollment.entity";
import { SkillEvaluationService } from "../skill-evaluation/skill-evaluation.service";
import { isKpiSemanticSkill } from "../competency/skill-semantics";

export type SkillSuggestionSource = "position_target" | "mandatory_course" | "team_learning" | "team_assessed";

export interface SkillSuggestion {
  skillName: string;
  sources: SkillSuggestionSource[];
}

// ลำดับความสำคัญของแหล่งที่มา — ใช้เรียงคำแนะนำ (เป้าหมายตำแหน่งที่แอดมินตั้งไว้
// สะท้อนความต้องการของแผนกตรงที่สุด, การประเมินจริงของหัวหน้าน้อยสุดเพราะเป็นแค่สิ่งที่
// เคยถูกประเมิน ไม่ใช่สิ่งที่ต้องมี)
const SOURCE_ORDER: SkillSuggestionSource[] = ["position_target", "mandatory_course", "team_learning", "team_assessed"];

// Skill Workspace — ทักษะที่ "เกี่ยวกับแผนก/ทีมนี้จริง" สำหรับฟอร์มเลือกทักษะบังคับของ
// นโยบายรายแผนก แทนการให้เลือกจากแคตตาล็อกทั้งหมด 51 รายการแบบไม่มีบริบท — อ่าน
// อย่างเดียวจากข้อมูลที่มีอยู่แล้ว:
//   position_target  — skill_target_levels ของตำแหน่งที่พนักงานในแผนกนี้ดำรงอยู่
//   mandatory_course — course_skill_weights ของคอร์สบังคับเรียนของแผนก
//                      (mandatory_course_rule + mandatory_learning_rules ที่ไม่ใช่ draft)
//   team_learning    — course_skill_weights ของคอร์สที่สมาชิกแผนกลงทะเบียนเรียน
//   team_assessed    — ทักษะที่หัวหน้าเคยประเมินสมาชิกแผนกนี้
@Injectable()
export class SkillSuggestionService {
  constructor(
    @InjectRepository(SkillTargetLevel) private targetRepo: Repository<SkillTargetLevel>,
    @InjectRepository(CourseSkillWeight) private weightRepo: Repository<CourseSkillWeight>,
    @InjectRepository(Enrollment) private enrollmentRepo: Repository<Enrollment>,
    private departments: DepartmentService,
    private evaluations: SkillEvaluationService
  ) {}

  async suggestForDepartment(department: string): Promise<SkillSuggestion[]> {
    const dept = department as Department;
    const [memberRows, mandatoryIds, ruleTargets] = await Promise.all([
      this.departments.listAllUserDepartments().then((rows) => rows.filter((r) => r.department === dept)),
      this.departments.getMandatoryCourseIds(dept),
      this.departments.getRuleCourseTargets(dept),
    ]);
    const memberIds = memberRows.map((r) => r.userId);
    const positions = [...new Set(memberRows.map((r) => r.position).filter((p): p is string => !!p))];
    const mandatoryCourseIds = [...new Set([...mandatoryIds, ...ruleTargets.map((t) => t.courseId)])];

    const [targets, mandatoryWeights, enrollments, evaluations] = await Promise.all([
      positions.length ? this.targetRepo.findBy({ position: In(positions) }) : Promise.resolve([]),
      mandatoryCourseIds.length ? this.weightRepo.findBy({ courseId: In(mandatoryCourseIds) }) : Promise.resolve([]),
      memberIds.length ? this.enrollmentRepo.findBy({ userId: In(memberIds) }) : Promise.resolve([]),
      Promise.all(memberIds.map((id) => this.evaluations.listForUser(id))).then((rows) => rows.flat()),
    ]);
    const enrolledCourseIds = [...new Set(enrollments.filter((e) => e.status !== "withdrawn").map((e) => e.courseId))];
    const teamWeights = enrolledCourseIds.length ? await this.weightRepo.findBy({ courseId: In(enrolledCourseIds) }) : [];

    const bySkill = new Map<string, Set<SkillSuggestionSource>>();
    const add = (skillName: string | undefined, source: SkillSuggestionSource) => {
      if (!skillName || isKpiSemanticSkill(skillName)) return;
      if (!bySkill.has(skillName)) bySkill.set(skillName, new Set());
      bySkill.get(skillName)!.add(source);
    };
    targets.forEach((t) => add(t.skillName, "position_target"));
    mandatoryWeights.filter((w) => w.weight > 0).forEach((w) => add(w.skillName, "mandatory_course"));
    teamWeights.filter((w) => w.weight > 0).forEach((w) => add(w.skillName, "team_learning"));
    evaluations.forEach((ev) => add(ev.skillName, "team_assessed"));

    const rank = (sources: SkillSuggestionSource[]) => Math.min(...sources.map((s) => SOURCE_ORDER.indexOf(s)));
    return [...bySkill.entries()]
      .map(([skillName, sources]) => ({ skillName, sources: SOURCE_ORDER.filter((s) => sources.has(s)) }))
      .sort((a, b) => rank(a.sources) - rank(b.sources) || b.sources.length - a.sources.length || a.skillName.localeCompare(b.skillName));
  }
}
