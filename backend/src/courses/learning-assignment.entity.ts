import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// "เลือกกลุ่มเป้าหมาย (User / Department / Position / Role)" (Workflow 22).
export const TARGET_TYPES = ["department", "position", "role", "user"] as const;
export type TargetType = (typeof TARGET_TYPES)[number];

// "เลือกบังคับหรือแนะนำ" (Workflow 22) — this app had no such distinction
// before; every assignment was implicitly mandatory.
export const ASSIGNMENT_TYPES = ["mandatory", "recommended"] as const;
export type AssignmentType = (typeof ASSIGNMENT_TYPES)[number];

// Workflow 22 — the ASSIGNMENT DECISION itself, separate from the Enrollment
// rows it produces. Before this, CoursesService.assignToDepartment generated
// an assignmentId with randomUUID() and never persisted it, so a bulk
// assignment to N people left no record tying those N Enrollment rows back
// together as one event, and no reason/justification was captured anywhere.
// Enrollment.assignmentId links each resulting enrollment back to the row
// here. targetValue's meaning depends on targetType: a Department enum
// value, a UserDepartment.position free-text string, a Keycloak realm role
// name, or a single userId — validated against the right source per type in
// CoursesService.assignCourse (a plain varchar column here, not FK/enum,
// since it spans 4 different real vocabularies).
@Entity("learning_assignments")
export class LearningAssignment {
  @PrimaryGeneratedColumn("uuid")
  assignmentId: string;

  @Column()
  courseId: string;

  @Column({ type: "enum", enum: TARGET_TYPES })
  targetType: TargetType;

  @Column()
  targetValue: string;

  @Column({ type: "enum", enum: ASSIGNMENT_TYPES, default: "mandatory" })
  assignmentType: AssignmentType;

  @Column()
  dueDate: string;

  @Column({ type: "text" })
  reason: string;

  @Column({ nullable: true })
  assignedBy?: string;

  // Denormalized display name — same convention as
  // TeamMembership.managerDisplayName (no user directory to resolve a
  // Keycloak user id from), so the Dashboard can show a real name instead
  // of the previous hardcoded "หัวหน้างาน" literal.
  @Column({ nullable: true })
  assignedByDisplayName?: string;

  @Column({ default: 0 })
  affectedUsers: number;

  @CreateDateColumn()
  createdAt: Date;
}
