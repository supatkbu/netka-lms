import { IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";

export class CreateEnrollmentDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsOptional()
  @IsString()
  userDisplayName?: string;

  @IsString()
  @IsNotEmpty()
  courseId: string;

  // Matches ENROLLMENT.type in the ER Diagram — drives the
  // "Self-Enroll" vs "Assigned by Department Head" split in Section 1 of the workflow.
  @IsIn(["self", "assigned"])
  type: "self" | "assigned";

  // Required when type === "assigned" — the manager who assigned it.
  // Maps to ENROLLMENT.assigned_by (FK -> USER).
  @IsOptional()
  @IsString()
  assignedBy?: string;

  @IsOptional()
  @IsString()
  assignedByDisplayName?: string;

  @IsOptional()
  @IsIn(["mandatory", "recommended"])
  assignmentType?: "mandatory" | "recommended";

  @IsOptional()
  @IsString()
  dueDate?: string;

  // "ระบุเหตุผลการมอบหมาย" (Workflow 22) — set by CoursesService
  // .assignToDepartment, not user-supplied directly.
  @IsOptional()
  @IsString()
  reason?: string;

  // Links back to the LearningAssignment batch this row came from — same
  // source as reason above.
  @IsOptional()
  @IsString()
  assignmentId?: string;
}
