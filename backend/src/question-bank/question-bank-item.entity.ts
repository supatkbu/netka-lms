import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

export type QuestionBankQuestionType = "Multiple Choice" | "True/False" | "Scenario";
export type QuestionBankDifficulty = "easy" | "medium" | "hard";
export type QuestionBankStatus = "draft" | "pending_review" | "approved" | "rejected";

// Workflow 15 (การสร้าง Question Bank): a question authored here is its own
// row, reusable across courses/products — unlike Quiz.questions (see
// quiz.entity.ts), which is a jsonb array embedded 1:1 on a single course's
// Quiz row with no reuse/versioning/review path. productId/skillId are
// FK-by-convention strings (same pattern as Quiz.courseId etc.) pointing at
// products.productId (library/product.entity.ts) and
// competency_skills.skillId (competency/competency-skill.entity.ts).
@Entity("question_bank_items")
export class QuestionBankItem {
  @PrimaryGeneratedColumn("uuid")
  questionId: string;

  // Auto-generated on create — see QuestionBankService.create()'s
  // `${productId}-Q####` scheme. Never user-typed (confirmed with user).
  @Column({ unique: true })
  questionCode: string;

  @Column()
  productId: string;

  @Column({ type: "enum", enum: ["Multiple Choice", "True/False", "Scenario"] })
  questionType: QuestionBankQuestionType;

  @Column({ type: "text" })
  questionText: string;

  @Column({ type: "simple-array" })
  choices: string[];

  @Column()
  correctIndex: number;

  @Column({ type: "text", nullable: true })
  explanation?: string;

  @Column({ type: "enum", enum: ["easy", "medium", "hard"] })
  difficulty: QuestionBankDifficulty;

  @Column({ nullable: true })
  skillId?: string;

  // Workflow 20 step 7 — carried over into QuizQuestion.weight when this item
  // is pulled into a quiz via the exam builder's "เลือกจาก Question Bank"
  // picker (see QuizQuestion.sourceQuestionId); not otherwise consumed here
  // since this table isn't itself part of live quiz delivery.
  @Column({ type: "int", nullable: true })
  weight?: number;

  @Column({ type: "simple-array", nullable: true })
  tags?: string[];

  @Column({ type: "enum", enum: ["draft", "pending_review", "approved", "rejected"], default: "draft" })
  status: QuestionBankStatus;

  @Column()
  createdBy: string;

  @Column({ type: "text", nullable: true })
  reviewerComment?: string;

  @Column({ nullable: true })
  reviewedBy?: string;

  @Column({ type: "timestamp", nullable: true })
  reviewedAt?: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
