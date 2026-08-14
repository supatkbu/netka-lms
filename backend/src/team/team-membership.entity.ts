import { Column, Entity, PrimaryColumn } from "typeorm";

// Stand-in for a real org chart / HRIS reporting-line feed (same category of
// gap as UserDepartment) — Keycloak only carries employee/manager/executive/
// admin roles, nothing like "who reports to whom". Without this, a manager's
// "team" had no real definition at all (see manager/page.tsx's old roster,
// which was really just "people I've assigned a course to"). userId is the
// primary key since each employee reports to exactly one manager.
@Entity("team_membership")
export class TeamMembership {
  @PrimaryColumn()
  userId: string;

  @Column({ nullable: true })
  userDisplayName?: string;

  @Column()
  managerId: string;

  // Admin-entered at the same time as managerId — there's no user directory
  // to resolve a Keycloak user id to a display name from (same limitation
  // as userDisplayName above), so the employee dashboard's "หัวหน้างาน:
  // ชื่อ" line has nothing else to read from.
  @Column({ nullable: true })
  managerDisplayName?: string;

  // "ตำแหน่งในทีม" from the mockup — real, admin-entered field (no HRIS
  // position/title feed either).
  @Column({ nullable: true })
  position?: string;

  // Mentor — deliberately separate from managerId (a real manager doesn't
  // have to be the same person as a coaching mentor). Optional: not every
  // employee has one assigned. Same denormalized-display-name convention
  // as managerDisplayName above (no user directory to resolve from).
  @Column({ nullable: true })
  mentorId?: string;

  @Column({ nullable: true })
  mentorDisplayName?: string;
}
