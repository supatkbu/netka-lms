import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Netka Academy สอนเรื่อง PDPA/NDPP โดยตรง แต่ตัวระบบเองไม่เคยเก็บ consent ของ
// พนักงานต่อการประมวลผลข้อมูลของตัวเอง — ตารางนี้ปิด gap นั้น หนึ่งแถวต่อการ
// เปลี่ยนสถานะ (append-only เหมือน org_audit_logs) เพื่อพิสูจน์ได้ว่า ณ เวลา
// ใดพนักงานยินยอม/ถอนความยินยอมไว้เมื่อไหร่ ไม่ใช่แค่ flag ล่าสุด
@Entity("consent_records")
export class ConsentRecord {
  @PrimaryGeneratedColumn("uuid")
  consentId: string;

  @Column()
  userId: string;

  @Column({ type: "enum", enum: ["data_processing"], default: "data_processing" })
  consentType: "data_processing";

  @Column()
  granted: boolean;

  @Column({ nullable: true })
  source?: string;

  @CreateDateColumn()
  createdAt: Date;
}
