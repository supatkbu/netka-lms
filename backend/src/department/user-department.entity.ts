import { Column, Entity, PrimaryColumn } from "typeorm";
import { DEPARTMENTS, Department } from "./departments";

export { DEPARTMENTS, Department };

// Stand-in for the ER diagram's DEPARTMENT/USER link — there's no HRIS feed
// in this app (Keycloak only carries employee/manager/executive/admin
// roles, not org-chart department), so this is set manually by an admin
// (see department.controller.ts) until a real HRIS sync exists.
@Entity("user_department")
export class UserDepartment {
  @PrimaryColumn()
  userId: string;

  @Column({ type: "enum", enum: [...DEPARTMENTS] })
  department: Department;

  // Job title (see role-tier.entity.ts for the taxonomy this is drawn
  // from). Lives here rather than only on TeamMembership.position because
  // UserDepartment covers every real person unconditionally — including
  // someone at the top of the reporting chain with no manager of their
  // own, who therefore has no TeamMembership row to hang a title off of.
  @Column({ nullable: true })
  position?: string;
}
