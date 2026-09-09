import { Column, Entity, PrimaryColumn } from "typeorm";

// One row per real Keycloak user (PK = the same `sub` claim used everywhere
// else in this app — see PermissionsService/UserPermissionOverride.userId),
// continuously overwritten by PresenceService.heartbeat as their open tab
// pings POST /presence/heartbeat every ~30s (see frontend/components/
// PresenceHeartbeat.tsx). No history is kept — this is a live "last seen"
// marker only, read by PermissionsService.listUsersWithRoles to compute each
// user's `online` flag for the admin directory
// (frontend/app/(app)/admin/users/page.tsx), not an audit/analytics trail.
@Entity("user_presence")
export class UserPresence {
  @PrimaryColumn()
  userId: string;

  @Column({ type: "timestamptz" })
  lastSeenAt: Date;
}
