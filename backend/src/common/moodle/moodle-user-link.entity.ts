import { Column, CreateDateColumn, Entity, PrimaryColumn } from "typeorm";

// Cache of the Keycloak↔Moodle user-identity bridge — Keycloak owns real
// authentication (UUIDs), Moodle only knows its own internal integer user
// ids, and there's no other identity table in this app to hang the mapping
// off of. Resolved once via MoodleUserProvisioningService, then reused so
// every enrolment doesn't re-hit Moodle's user-lookup/create web services.
@Entity("moodle_user_links")
export class MoodleUserLink {
  @PrimaryColumn()
  userId: string;

  @Column({ type: "int" })
  moodleUserId: number;

  @CreateDateColumn()
  createdAt: Date;
}
