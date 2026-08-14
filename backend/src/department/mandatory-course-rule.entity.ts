import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";
import { DEPARTMENTS, Department } from "./departments";

// Section 12 of the Netka System course plan: which courses are mandatory
// for each department. Seeded once from that plan's table — no authoring
// UI for this yet, since the mapping is fixed curriculum policy, not
// something that changes per-admin like course content does.
@Entity("mandatory_course_rule")
export class MandatoryCourseRule {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "enum", enum: [...DEPARTMENTS] })
  department: Department;

  @Column()
  courseId: string;
}
