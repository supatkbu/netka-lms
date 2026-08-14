import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn } from "typeorm";
import { OrgUnit } from "./org-unit.entity";

// ---- Migration bridge: Department enum เดิม → org_unit ใหม่ ----
// One row per old enum value. needsConfirmation=true rows are the ambiguous
// ones (Engineer/Presales/Dev/Management/Executive/Finance) that HR must
// resolve before cutover — exactly the "Mapping ได้รับการยืนยันแล้วหรือไม่?"
// gate in the migration flow. Auto-confirmed rows are exact name matches.
@Entity("department_enum_org_unit_map")
export class DepartmentOrgUnitMap {
  // PK = the enum value itself ("Sales", "DPO", ...) — one mapping each.
  @PrimaryColumn()
  department: string;

  @ManyToOne(() => OrgUnit, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "orgUnitId" })
  orgUnit?: OrgUnit;

  @Column({ nullable: true })
  orgUnitId?: string;

  @Column({ default: true })
  needsConfirmation: boolean;

  @Column({ nullable: true })
  confirmedBy?: string;

  @Column({ type: "timestamp", nullable: true })
  confirmedAt?: Date;

  @Column({ type: "text", nullable: true })
  note?: string;
}

// ---- สังกัดใหม่ของพนักงาน (คู่ขนานกับ user_department ระหว่าง parallel run) ----
// user_department (enum) stays authoritative until cutover; rows appear here
// as HR confirms the mapping. Same shape as UserDepartment on purpose.
@Entity("user_org_units")
export class UserOrgUnit {
  @PrimaryColumn()
  userId: string;

  @ManyToOne(() => OrgUnit, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "orgUnitId" })
  orgUnit: OrgUnit;

  @Column()
  orgUnitId: string;

  @Column({ nullable: true })
  position?: string;
}

// ---- กฎกำหนดวิชาต่อหน่วยงาน (ตารางเดียว แทนที่กลไก 4 ชั้นเดิมหลัง cutover) ----
// mandatory = ต้องเรียน (auto-enroll + deadline), recommended = แนะนำ
// (โชว์ใน catalog ไม่บังคับ). includeDescendants=true means a rule on
// "cco" covers every department/team under it — the whole point of the tree.
export type RequirementType = "mandatory" | "recommended";

@Entity("org_unit_course_requirements")
export class OrgUnitCourseRequirement {
  @PrimaryGeneratedColumn("uuid")
  requirementId: string;

  @ManyToOne(() => OrgUnit, { onDelete: "CASCADE" })
  @JoinColumn({ name: "orgUnitId" })
  orgUnit: OrgUnit;

  @Column()
  orgUnitId: string;

  // Moodle course id — same string bridge as CourseMeta.courseId (no FK,
  // Moodle lives in a different database).
  @Column()
  courseId: string;

  @Column({ type: "enum", enum: ["mandatory", "recommended"], default: "mandatory" })
  requirementType: RequirementType;

  @Column({ nullable: true })
  deadlineDays?: number;

  @Column({ type: "date", nullable: true })
  effectiveFrom?: string;

  @Column({ type: "date", nullable: true })
  effectiveTo?: string;

  @Column({ default: true })
  includeDescendants: boolean;

  @Column({ nullable: true })
  createdBy?: string;

  @CreateDateColumn()
  createdAt: Date;
}

// ---- Case Study จากงานจริง (บทเรียนจากโครงการ/เหตุการณ์) ----
// classification gates who can read it: public = ทุกคน, internal = พนักงาน
// ทุกแผนก, restricted = เฉพาะหน่วยงานต้นทาง (sourceOrgUnitId) และสายบังคับ
// บัญชาเหนือมัน. productId/courseId stay convention-strings like everywhere
// else; sourceOrgUnitId is a real FK since org_units is same-DB.
export type CaseStudyClassification = "public" | "internal" | "restricted";

@Entity("case_studies")
export class CaseStudy {
  @PrimaryGeneratedColumn("uuid")
  caseStudyId: string;

  @Column()
  title: string;

  @Column({ type: "text" })
  summary: string;

  // บทเรียนที่ได้ (lesson learned) — the reusable teaching core, kept apart
  // from summary so course authors can lift it straight into a lesson.
  @Column({ type: "text", nullable: true })
  lessonLearned?: string;

  @Column({ type: "enum", enum: ["public", "internal", "restricted"], default: "internal" })
  classification: CaseStudyClassification;

  @Column({ nullable: true })
  productId?: string;

  @Column({ nullable: true })
  courseId?: string;

  @ManyToOne(() => OrgUnit, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "sourceOrgUnitId" })
  sourceOrgUnit?: OrgUnit;

  @Column({ nullable: true })
  sourceOrgUnitId?: string;

  @Column({ type: "enum", enum: ["draft", "published"], default: "draft" })
  status: "draft" | "published";

  @Column({ nullable: true })
  createdBy?: string;

  @CreateDateColumn()
  createdAt: Date;
}
