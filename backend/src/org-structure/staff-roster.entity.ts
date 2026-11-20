import { Column, Entity, PrimaryColumn } from "typeorm";

// One row per employee from the HR roster (Netka_Staff_Merged_2026). It is the
// source the first-login auto-claim reads (staff-roster.service.ts); Keycloak
// itself only knows name/email, not department, position or supervisor.
// Loaded by org-structure/load-staff-roster.script.ts, never hand-typed.
@Entity("staff_roster")
export class StaffRoster {
  @PrimaryColumn()
  empId: string;

  @Column()
  nameEn: string;

  @Column({ nullable: true })
  nameTh?: string;

  @Column({ nullable: true })
  nickname?: string;

  // Raw roster values, kept as supplied ("-" stays "-").
  @Column({ nullable: true })
  department?: string;

  @Column({ nullable: true })
  section?: string;

  @Column({ nullable: true })
  position?: string;

  // Resolved at load time from department/section (see staff-roster.logic.ts).
  @Column({ nullable: true })
  orgUnitId?: string;

  @Column({ nullable: true })
  supervisorEmpId?: string;

  @Column({ nullable: true })
  supervisorNameEn?: string;

  // Only supervisors the user confirmed are written to team_membership;
  // 2025-chart references stay here as information only.
  @Column({ default: false })
  supervisorConfirmed: boolean;

  // Filled from the Keycloak account when the person is matched — the roster
  // file itself carries no email.
  @Column({ nullable: true })
  email?: string;

  @Column({ nullable: true })
  claimedUserId?: string;

  @Column({ type: "timestamptz", nullable: true })
  claimedAt?: Date;
}
