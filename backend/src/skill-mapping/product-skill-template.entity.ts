import { Column, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from "typeorm";

// ชุดทักษะประจำผลิตภัณฑ์ (NDPP, NLG, NSDX, ...) — ตั้งไว้ล่วงหน้าได้ก่อนคอร์สของ
// ผลิตภัณฑ์นั้นเข้าระบบ แล้วใช้เป็น "ทักษะแนะนำ" ของทุกคอร์สที่ tag ตรงกัน
// (/admin/skill-workspace แท็บ "คอร์ส → ทักษะ") ไม่ได้ให้คะแนนทักษะเอง — คะแนน
// มาจาก course_skill_weights ของคอร์สจริงเท่านั้น. product = CourseMeta.tag
// (= products.productId) — free text เหมือน tag เพราะผลิตภัณฑ์ที่ยังไม่เข้าระบบ
// อาจยังไม่มีแถวใน products
@Entity("product_skill_templates")
@Unique(["product", "skillName"])
export class ProductSkillTemplate {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  product: string;

  @Column()
  skillName: string;

  // น้ำหนักแนะนำ 0–100 (หลัก 100 / รอง 50 / เสริม 20 ใน UI)
  @Column({ type: "int" })
  weight: number;

  @Column({ nullable: true })
  updatedBy?: string;

  @UpdateDateColumn({ type: "timestamptz" })
  updatedAt: Date;
}
