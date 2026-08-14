import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// คำขอใช้สิทธิ PDPA ของพนักงานต่อข้อมูลของตัวเอง (เข้าถึง/ลบ/แก้ไข) — ปิด gap
// ที่ระบบสอน PDPA เองแต่ไม่เคยมีช่องทางให้พนักงานใช้สิทธินี้จริง
//
// erasure ตั้งใจไม่ลบข้อมูลอัตโนมัติข้ามตาราง (เสี่ยงกับข้อมูลจริงที่ระบบอื่น
// อาจอ้างอิงอยู่ เช่น audit trail, enrollment ที่ manager assign ไว้) —
// erasureChecklist เก็บรายชื่อตารางที่ต้องตรวจ/ล้างด้วยมือ ทีละรายการ จนครบ
// ค่อยปิดคำขอ ให้แอดมินเป็นคนตัดสินใจจริงต่อแต่ละตาราง ไม่ใช่ระบบตัดสินใจเอง
@Entity("data_subject_requests")
export class DataSubjectRequest {
  @PrimaryGeneratedColumn("uuid")
  requestId: string;

  @Column()
  userId: string;

  @Column({ type: "enum", enum: ["access", "erasure", "rectification"] })
  requestType: "access" | "erasure" | "rectification";

  @Column({ type: "enum", enum: ["pending", "in_progress", "completed", "rejected"], default: "pending" })
  status: "pending" | "in_progress" | "completed" | "rejected";

  @Column({ type: "text", nullable: true })
  details?: string;

  // เฉพาะ erasure: { table: string, done: boolean }[] — สร้างตอนยื่นคำขอจาก
  // รายการตารางที่ PdpaService.exportUserData ก็ใช้ query ชุดเดียวกัน
  @Column({ type: "jsonb", nullable: true })
  erasureChecklist?: { table: string; done: boolean }[];

  @CreateDateColumn()
  requestedAt: Date;

  @Column({ nullable: true })
  handledBy?: string;

  @Column({ type: "timestamp", nullable: true })
  handledAt?: Date;

  @Column({ type: "text", nullable: true })
  resolutionNote?: string;
}
