import { Column, CreateDateColumn, Entity, PrimaryColumn } from "typeorm";

export type ProductStatus = "active" | "deprecated";

// The company's real product line (every top-level folder under
// Z:\OVA Official / D:\LMS\lesson is one of these) — a first-class row
// instead of the free-text tag/product strings CourseMeta.tag and
// ContentFile.product already use, so SourceDocument/CourseSourceLink get
// real referential integrity instead of every author re-typing the
// product code by hand.
@Entity("products")
export class Product {
  @PrimaryColumn()
  productId: string; // e.g. "NDPP", "NLG", "NSDX", "NNMX"

  @Column()
  name: string;

  @Column({ nullable: true })
  description?: string;

  @Column({ type: "enum", enum: ["active", "deprecated"], default: "active" })
  status: ProductStatus;

  @CreateDateColumn()
  createdAt: Date;
}
