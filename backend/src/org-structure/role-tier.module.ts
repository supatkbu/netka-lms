import { Body, Controller, Get, Injectable, Module, OnModuleInit, Param, Patch, Post } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsArray, IsIn, IsNotEmpty, IsString } from "class-validator";
import { RoleTier, RoleTierDefinition } from "./role-tier.entity";
import { Roles } from "../auth/roles.guard";
import { SKILL_PERM } from "../skill-workspace/skill-permissions";

const TIERS: RoleTier[] = ["employee", "manager", "executive", "admin"];

// Seeded once on first boot if the table is empty — the org-chart
// "โครงสร้างผู้ใช้งานใน LMS" reference exactly as authored. Tiers map
// 1:1 onto this app's real Keycloak realm roles (employee/manager/
// executive/admin already gate every @Roles-decorated route); this table
// only adds the job-title/sub-level/permission reference underneath each,
// for TeamMembership.position / UserDepartment.position to be assigned
// from instead of free text.
//
// Permissions are captured verbatim as authored. Cross-checked against
// what's actually implemented here — most already are (course/pretest/
// posttest/learning path/skill gap/certificate/course-request for
// employee; team roster/team pretest-posttest/individual skill gap/course
// assignment/progress tracking/IDP/team comparison report for manager;
// org overview/headcount/org skill gap/readiness/development results/
// completion rate/business-impact courses for executive; nearly all of
// admin's list). Three items have no supporting feature anywhere in this
// app yet, same "captured for real, not fabricated as working" disclosure
// used elsewhere in this codebase rather than silently dropping them:
// employee's "ส่งหลักฐานหรือ Assignment" (no evidence/assignment upload
// exists — course content upload is admin-side only), manager's "อนุมัติ
// Learning Path" and "ประเมินผลหลังอบรม" (no distinct approval/
// post-training-evaluation step exists beyond the pass/fail quiz score
// already gating a learning path's progression), and executive's "ดู
// Successor หรือผู้สืบทอดตำแหน่ง" / "อนุมัติงบประมาณและแผนพัฒนา" (no
// succession model or finance data anywhere in this system — same gap
// dashboard.module.ts already discloses for Talent/Succession Readiness
// and Training Budget). Admin's "สร้างตำแหน่งงาน" is real as of this
// module (see addPosition below); "สร้างฝ่ายและหน่วยงาน" stays
// aspirational since Department is still a fixed Postgres enum, not an
// admin-creatable list.
const SEED: RoleTierDefinition[] = [
  {
    roleTier: "employee",
    label: "พนักงาน",
    subLevels: ["พนักงานใหม่", "พนักงานทั่วไป", "พนักงานอาวุโส"],
    positions: [
      "Officer", "Engineer", "Software Engineer", "Support Engineer", "Business Analyst",
      "Sales Executive", "Marketing Officer", "Accounting Officer", "HR Officer",
      "Learning & Development Officer", "Senior Officer", "Senior Engineer",
    ],
    permissions: [
      "ดูรายวิชาของตนเอง", "ทำ Pretest และ Post-test", "ดู Learning Path", "ดูผลการเรียน",
      "ดู Skill Gap", "ดาวน์โหลด Certificate", "ขอเรียนรายวิชาเพิ่มเติม", "ส่งหลักฐานหรือ Assignment",
      "เข้าถึงกระดานสนทนา",
      // Skill Workspace (/admin/skill-workspace) — skill.view_own จากเอกสารออกแบบ
      // ต้นฉบับ ให้เฉพาะ employee เท่านั้นตามที่เอกสารเสนอตรงๆ (ดูหมายเหตุข้อขัดแย้ง
      // ใน skill-workspace/skill-permissions.ts — หัวหน้างาน/ผู้บริหาร/แอดมิน จึงไม่มี
      // "ดู Skill Profile ของตนเอง" ของตัวเอง ยังไม่ได้แก้ในรอบนี้ รอทีมตัดสินใจ)
      SKILL_PERM.VIEW_OWN,
    ],
  },
  {
    roleTier: "manager",
    label: "หัวหน้างาน",
    subLevels: ["Team Lead", "Supervisor", "Assistant Manager", "Manager", "Department Head"],
    positions: [
      "Support Team Lead", "Engineering Team Lead", "Sales Supervisor", "Project Manager",
      "R&D Manager", "Marketing Manager", "Head of Research & Development", "Head of Professional Service",
    ],
    permissions: [
      "ดูรายชื่อพนักงานในทีม", "ดูผล Pretest และ Post-test ของลูกทีม", "ดู Skill Gap รายบุคคล",
      "มอบหมายรายวิชา", "อนุมัติ Learning Path", "ติดตามความคืบหน้าการเรียน", "ประเมินผลหลังอบรม",
      "จัดทำ Individual Development Plan", "ดูรายงานเปรียบเทียบสมาชิกในทีม",
      "เข้าถึงกระดานสนทนา", "ดูข้อมูลเชิงลึกกระดานสนทนา",
      // Skill Workspace — skill.view_all (ขอบเขตทีมตนเอง) + skill.assess
      SKILL_PERM.VIEW_TEAM, SKILL_PERM.ASSESS,
    ],
  },
  {
    roleTier: "executive",
    label: "ผู้บริหาร",
    subLevels: ["Department Director", "Vice President", "Chief Officer", "Chief Executive Officer"],
    positions: [
      "Chief Commercial Officer", "Chief Technology Officer", "Chief Financial Officer",
      "Chief Governance & Sustainability Officer", "Chief Executive Officer",
    ],
    permissions: [
      "ดูภาพรวมทั้งสายงาน", "ดูจำนวนพนักงานในแต่ละฝ่าย", "ดู Skill Gap ระดับองค์กร", "ดูความพร้อมของบุคลากร",
      "ดูผลการพัฒนาพนักงาน", "ดูอัตราการเรียนสำเร็จ", "ดูรายวิชาที่มีผลต่อธุรกิจ", "ดูความเสี่ยงด้านบุคลากร",
      "ดู Successor หรือผู้สืบทอดตำแหน่ง", "อนุมัติงบประมาณและแผนพัฒนา",
      "เข้าถึงกระดานสนทนา", "ดูข้อมูลเชิงลึกกระดานสนทนา",
      // Skill Workspace — skill.view_all (ขอบเขตภาพรวมองค์กร)
      SKILL_PERM.VIEW_ORG_OVERVIEW,
    ],
  },
  {
    roleTier: "admin",
    label: "แอดมิน",
    subLevels: ["LMS Admin", "Course Admin", "Content Owner", "Instructor", "HR/L&D Admin", "System Admin"],
    positions: ["LMS Admin", "Course Admin", "Content Owner", "Instructor", "HR/L&D Admin", "System Admin"],
    permissions: [
      "เพิ่มและแก้ไขข้อมูลพนักงาน", "จัดการโครงสร้างองค์กร", "สร้างฝ่ายและหน่วยงาน", "สร้างตำแหน่งงาน",
      "สร้างรายวิชา", "อัปโหลดเนื้อหา", "สร้างข้อสอบ", "กำหนดรายวิชาบังคับเรียน", "ตรวจสอบและอนุมัติเนื้อหา",
      "เผยแพร่รายวิชา", "จัดการ Certificate", "ดูรายงานทั้งหมด", "จัดการสิทธิ์ผู้ใช้งาน",
      "เข้าถึงกระดานสนทนา", "ดูข้อมูลเชิงลึกกระดานสนทนา",
      // Skill Workspace — skill.view_all (ขอบเขตทุกคน) + skill.manage_rules
      SKILL_PERM.VIEW_ALL, SKILL_PERM.MANAGE_RULES,
    ],
  },
];

class AddPositionDto {
  @IsIn(TIERS)
  roleTier: RoleTier;

  @IsString()
  @IsNotEmpty()
  position: string;
}

// Workflow 7 ("Role และ Permission") ขั้นตอน "กำหนด Permission Default" —
// เดิม role_tiers.permissions ถูก seed ครั้งเดียวจากค่า hardcode ใน SEED
// ด้านบน ไม่มี endpoint ให้แก้ไขเลย (แก้ได้แค่ระดับ "รายคน" ผ่าน
// UserPermissionOverride) ตัวนี้ปิดช่องว่างนั้น — แทนที่ permissions ทั้งชุด
// ของ role นั้นในคำขอเดียว (เดียวกับ SkillMappingService.setWeightsForCourse
// ที่ให้ frontend ส่งชุดเต็มมาแทนที่ทุกครั้ง ไม่ใช่ patch ทีละรายการ)
class UpdatePermissionsDto {
  @IsArray()
  @IsString({ each: true })
  permissions: string[];
}

@Injectable()
export class RoleTierService implements OnModuleInit {
  constructor(@InjectRepository(RoleTierDefinition) private repo: Repository<RoleTierDefinition>) {}

  async onModuleInit() {
    const count = await this.repo.count();
    if (count > 0) return;
    await this.repo.save(SEED.map((s) => this.repo.create(s)));
  }

  list(): Promise<RoleTierDefinition[]> {
    return this.repo.find({ order: { roleTier: "ASC" } });
  }

  // Makes admin's "สร้างตำแหน่งงาน" (create job positions) a real action —
  // same additive-only pattern as CompetencyService.addSkill.
  async addPosition(roleTier: RoleTier, position: string): Promise<RoleTierDefinition> {
    const row = await this.repo.findOneByOrFail({ roleTier });
    if (!row.positions.includes(position)) {
      row.positions = [...row.positions, position];
      await this.repo.save(row);
    }
    return row;
  }

  // Workflow 7 ("Role และ Permission") ขั้นตอน "กำหนด Permission Default" —
  // แทนที่ permissions ทั้งชุดของ role นี้ ผลคือ PermissionsService.hasPermission's
  // role-default fallback (ขั้นตอน "ตรวจ Permission จาก Role") อ่านค่าใหม่
  // ทันทีในการตรวจสิทธิ์ครั้งถัดไป ไม่ต้อง deploy ใหม่เหมือนตอนที่ยังเป็น
  // hardcoded SEED อย่างเดียว
  async updatePermissions(roleTier: RoleTier, permissions: string[]): Promise<RoleTierDefinition> {
    const row = await this.repo.findOneByOrFail({ roleTier });
    row.permissions = permissions;
    return this.repo.save(row);
  }
}

// GET   /role-tiers — the full "โครงสร้างผู้ใช้งานใน LMS" reference, all 4
//                      tiers at once
// POST  /role-tiers/:roleTier/positions — admin adds a new job title under
//                      an existing tier
// PATCH /role-tiers/:roleTier/permissions — Workflow 7 "กำหนด Permission
//                      Default" — replaces this tier's whole default
//                      permission set
@Controller("role-tiers")
export class RoleTierController {
  constructor(private readonly service: RoleTierService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Post(":roleTier/positions")
  @Roles("admin")
  addPosition(@Param("roleTier") roleTier: RoleTier, @Body() dto: AddPositionDto) {
    return this.service.addPosition(roleTier, dto.position);
  }

  @Patch(":roleTier/permissions")
  @Roles("admin")
  updatePermissions(@Param("roleTier") roleTier: RoleTier, @Body() dto: UpdatePermissionsDto) {
    return this.service.updatePermissions(roleTier, dto.permissions);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([RoleTierDefinition])],
  controllers: [RoleTierController],
  providers: [RoleTierService],
  exports: [RoleTierService],
})
export class RoleTierModule {}
