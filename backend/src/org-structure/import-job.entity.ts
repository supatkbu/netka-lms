import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// ประวัติการนำเข้าพนักงานเป็นชุด (CSV) — ปิด gap: เดิมมีแค่ import-employees.script.ts
// ที่รันด้วยมือจาก command line ไม่มีที่เก็บผลลัพธ์/ประวัติการรันไว้ดูย้อนหลัง
@Entity("import_jobs")
export class ImportJob {
  @PrimaryGeneratedColumn("uuid")
  jobId: string;

  @Column()
  fileName: string;

  @Column({ type: "int" })
  totalRows: number;

  @Column({ type: "int" })
  successCount: number;

  @Column({ type: "int" })
  failCount: number;

  // รายละเอียดผลแต่ละแถว: { row, username, ok, error? }[]
  @Column({ type: "jsonb" })
  results: { row: number; username: string; ok: boolean; error?: string }[];

  @Column()
  importedBy: string;

  @CreateDateColumn()
  createdAt: Date;
}
