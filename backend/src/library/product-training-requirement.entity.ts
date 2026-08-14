import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";
import { DEPARTMENTS, Department } from "../department/departments";

// "ใครต้องเรียนอะไร" tied straight to the product library — deliberately
// NOT to CourseMeta/MandatoryLearningRule. Most of the 18 real products
// catalogued in source_documents have no Moodle course yet (only NDPP/NLG/
// NSDX do), so a course-based rule can't express "Engineer must know NSDX"
// today. This row expresses the requirement itself; once a real course
// exists for a product, CourseSourceLink already connects that course back
// to this product's documents, and a real MandatoryLearningRule can be
// authored separately to actually auto-enroll people — this table is the
// upstream "should a course even be assigned" input to that decision, not
// a replacement for it.
@Entity("product_training_requirements")
export class ProductTrainingRequirement {
  @PrimaryGeneratedColumn("uuid")
  requirementId: string;

  @Column()
  productId: string;

  // Null = applies company-wide (matches MandatoryLearningRule's own
  // "empty departments = everyone" convention).
  @Column({ type: "enum", enum: [...DEPARTMENTS], nullable: true })
  department?: Department;

  // Narrower than department (e.g. "Senior Engineer" vs all of Engineer) —
  // free text, same convention as TeamMembership.position; optional.
  @Column({ nullable: true })
  position?: string;

  @Column({ default: true })
  isMandatory: boolean;

  // Why this group needs this product's knowledge — carried forward so the
  // requirement is self-explaining instead of a bare department/product
  // pair someone has to go re-justify later.
  @Column({ type: "text", nullable: true })
  reason?: string;

  @Column({ nullable: true })
  addedBy?: string;

  @CreateDateColumn()
  createdAt: Date;
}
