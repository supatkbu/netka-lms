import { Column, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from "typeorm";

// Admin-pinned question set for one learner on one course's multi-set quiz
// (e.g. NET501's fixed certification forms A/B/C = setIndex 0/1/2 — see
// QuizService.pickQuestionSetRange). When a row exists, the learner gets
// exactly that set instead of the random "anything but last time's" draw;
// deleting the row returns them to the random draw. Kept in its own table
// rather than as an enrollments column because enrollments.updatedAt is
// read as "when this course was passed" by the weekly learning-hours
// tracker, and an admin re-pinning a form must not move that.
@Entity("quiz_set_assignments")
@Unique(["userId", "courseId"])
export class QuizSetAssignment {
  @PrimaryGeneratedColumn("uuid")
  assignmentId: string;

  @Column()
  userId: string;

  @Column()
  courseId: string;

  @Column({ type: "int" })
  setIndex: number;

  @Column({ nullable: true })
  assignedBy?: string;

  @UpdateDateColumn({ type: "timestamptz" })
  updatedAt: Date;
}
