import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";

// board > committee > division (C-level) > department > team; "office" =
// หน่วยเล็กที่ขึ้นตรงผู้บริหาร (DPO, Strategy & Risk, IT Support, Company
// Secretary) which sits outside the dept/team ladder.
export type OrgUnitType = "board" | "committee" | "division" | "department" | "team" | "office";

// โครงสร้างองค์กรจริงแบบลำดับชั้น (Netka Org Chart 2025 V3.0.0) — replaces
// the FLAT Department enum's inability to answer "ทีมนี้อยู่ใต้ใคร".
// PK is a human-readable slug ("marketing", "sales-domestic") rather than a
// uuid: stable across reseeds, readable in requirement rules and logs, and
// trivially diffable against the org chart when HR reviews the mapping.
// parentId is a REAL foreign key (same-DB self reference) — the first FK in
// this schema, deliberate: org tree integrity is exactly the kind of
// in-database invariant string-key conventions can't protect.
@Entity("org_units")
export class OrgUnit {
  @PrimaryColumn()
  orgUnitId: string;

  @Column()
  name: string;

  @Column({ nullable: true })
  nameTh?: string;

  @Column({ type: "enum", enum: ["board", "committee", "division", "department", "team", "office"] })
  unitType: OrgUnitType;

  @ManyToOne(() => OrgUnit, { nullable: true, onDelete: "RESTRICT" })
  @JoinColumn({ name: "parentId" })
  parent?: OrgUnit;

  @Column({ nullable: true })
  parentId?: string;

  // e.g. "Chief Commercial Officer (CCO)" — display only.
  @Column({ nullable: true })
  headTitle?: string;

  @Column({ default: 0 })
  sortOrder: number;

  // Soft-retire a unit on the next org-chart revision instead of deleting
  // (history in user_org_unit/requirements keeps pointing somewhere real).
  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
