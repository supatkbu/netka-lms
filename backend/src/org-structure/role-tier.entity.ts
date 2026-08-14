import { Column, Entity, PrimaryColumn } from "typeorm";

// Matches this app's 4 real Keycloak realm roles (employee/manager/
// executive/admin) exactly — not a new access-control layer, just the
// reference taxonomy of sub-levels/job titles/permissions each already-real
// role carries, so admin authoring UIs have a real picker instead of free
// text, and so the permission list can be checked against what's actually
// implemented rather than taken on faith.
export type RoleTier = "employee" | "manager" | "executive" | "admin";

@Entity("role_tiers")
export class RoleTierDefinition {
  @PrimaryColumn({ type: "enum", enum: ["employee", "manager", "executive", "admin"] })
  roleTier: RoleTier;

  @Column()
  label: string;

  // Internal sub-levels within this tier (e.g. "Team Lead".."Department
  // Head" under หัวหน้างาน) — informational grouping, not a separate
  // Keycloak role of its own.
  @Column({ type: "simple-array" })
  subLevels: string[];

  // Real, assignable job titles for this tier — what TeamMembership.position
  // / UserDepartment.position should be drawn from.
  @Column({ type: "simple-array" })
  positions: string[];

  // Descriptive permission list as authored — see role-tier.module.ts's
  // seed comment for which of these already exist as real features here
  // vs. are still aspirational.
  @Column({ type: "simple-array" })
  permissions: string[];
}
