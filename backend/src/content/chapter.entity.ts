import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

// Course structure (Section 1 of the content-upload plan) — Moodle's course
// object has no first-class chapter/lesson concept of its own, so this is
// Netka Academy's own layer on top, keyed by courseId (Moodle's course id)
// the same way CourseMeta already is.
@Entity("chapters")
export class Chapter {
  @PrimaryGeneratedColumn("uuid")
  chapterId: string;

  @Column()
  courseId: string;

  @Column()
  title: string;

  // "กำหนดวัตถุประสงค์ของ Module" (Workflow 11) — what the learner should be
  // able to do after finishing every Lesson in this Chapter. Distinct from
  // CourseMeta's whole-course objectives/learningOutcome.
  @Column({ nullable: true })
  objective?: string;

  @Column({ default: 0 })
  order: number;
}
