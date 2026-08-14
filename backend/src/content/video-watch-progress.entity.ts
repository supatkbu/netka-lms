import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm";

// Workflow 25 (การติดตามวิดีโอ) — ปิด gap ที่เดิม LessonProgress เป็นแค่
// marker แบบ binary (มีแถว = เรียนจบ, ไม่มีแถว = ยังไม่เริ่ม) ไม่เคยเก็บ
// ตำแหน่งที่ดูล่าสุด/เวลาที่ดูจริงสะสม/เปอร์เซ็นต์ไว้เลย — คนดูวิดีโอ 50%
// แล้วปิดไปก่อนหน้านี้จะไม่มีร่องรอยอะไรเหลือ ต้องเริ่มนับใหม่ทุกครั้ง
// ตารางนี้ 1 แถวต่อ (userId, lessonId) แทน "Learning Session" — startedAt คือ
// ครั้งแรกที่เปิดวิดีโอนี้ ไม่ได้แยกเป็น session log หลายรอบ (เพียงพอต่อ
// ความต้องการจริง: resume ตำแหน่งล่าสุด + สถานะ completed/in_progress)
@Entity("video_watch_progress")
export class VideoWatchProgress {
  @PrimaryColumn()
  userId: string;

  @PrimaryColumn()
  lessonId: string;

  @Column()
  courseId: string;

  // ความยาววิดีโอจริง (วินาที) — มาจาก video.duration ฝั่ง client ครั้งแรกที่
  // มีการรายงาน อาจอัปเดตซ้ำได้ถ้า metadata โหลดช้ากว่ารอบแรก
  @Column({ type: "float", nullable: true })
  durationSeconds?: number;

  // ตำแหน่งล่าสุดที่ดู (วินาที) — ใช้ resume ตอนเปิดวิดีโอซ้ำ (ข้อ 7 "ระบบ
  // บันทึกตำแหน่งล่าสุด")
  @Column({ type: "float", default: 0 })
  lastPositionSeconds: number;

  // เวลาที่ "ดูจริง" สะสม (วินาที) — เพิ่มทีละช่วงสั้นๆ ตอน video กำลังเล่น
  // เท่านั้น (ไม่นับตอน seek ข้าม) แยกจาก lastPositionSeconds ซึ่งเป็นแค่
  // ตำแหน่งปัจจุบัน ไม่ใช่เวลาที่ดูจริง (ข้อ 5 "บันทึกเวลาที่ดูจริง")
  @Column({ type: "float", default: 0 })
  watchedSeconds: number;

  // เปอร์เซ็นต์ที่ดูถึง (ตำแหน่งไกลสุดที่เคยไปถึง / ความยาว) — คงสูตรเดียว
  // กับที่ frontend ใช้เช็ค completionThreshold เดิม (currentTime/duration)
  // ไม่เปลี่ยนเกณฑ์ผ่านเดิม แค่บันทึกไว้จริงแทนที่จะคำนวณทิ้งทุกครั้ง
  @Column({ type: "float", default: 0 })
  watchPercent: number;

  @Column({ type: "enum", enum: ["in_progress", "completed"], default: "in_progress" })
  status: "in_progress" | "completed";

  @CreateDateColumn()
  startedAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
