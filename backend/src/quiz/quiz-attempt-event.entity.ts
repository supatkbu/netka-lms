import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

// เหตุการณ์ที่เบราว์เซอร์รายงานระหว่างทำแบบทดสอบ (ออกจากหน้าจอ ออกจากเต็มจอ
// พยายามคัดลอก/พิมพ์ ฯลฯ) เก็บไว้ให้ผู้ตรวจดูภายหลังเท่านั้น ไม่มีผลต่อคะแนน
// ไม่เก็บภาพหน้าจอหรือภาพจากกล้อง
export const QUIZ_EVENT_TYPES = [
  "tab_hidden",
  "tab_visible",
  "window_blur",
  "window_focus",
  "fullscreen_exit",
  "fullscreen_enter",
  "copy_attempt",
  "context_menu",
  "print_attempt",
  "printscreen_key",
  "shortcut_blocked",
  "devtools_shortcut",
  "multi_screen_detected",
  "question_timeout",
  "question_time",
] as const;
export type QuizEventType = (typeof QUIZ_EVENT_TYPES)[number];

@Entity("quiz_attempt_events")
@Index(["courseId", "userId", "occurredAt"])
export class QuizAttemptEvent {
  @PrimaryGeneratedColumn("uuid")
  eventId: string;

  @Column()
  userId: string;

  @Column()
  courseId: string;

  // draft ของครั้งที่สอบ (ถ้ามี) ใช้จัดกลุ่มเหตุการณ์ต่อครั้ง
  @Column({ nullable: true })
  draftId?: string;

  @Column({ type: "varchar", length: 40 })
  type: QuizEventType;

  @Column({ type: "int", nullable: true })
  questionNo?: number;

  // false = เก็บไว้ในบันทึกแต่ไม่รวมในยอด (เช่น โฟกัสหายแวบเดียว)
  @Column({ default: true })
  counted: boolean;

  @Column({ type: "varchar", length: 200, nullable: true })
  detail?: string;

  @Column({ type: "timestamptz" })
  occurredAt: Date;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt: Date;
}
