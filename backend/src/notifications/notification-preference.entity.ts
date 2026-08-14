import { Column, Entity, PrimaryColumn } from "typeorm";

// One row per user, created lazily on first PATCH (see
// NotificationsService.updatePreferences) — a user who never visits the
// settings page has no row here and getPreferences() reports both toggles
// as on (today's actual behavior) rather than needing a backfill migration.
@Entity("notification_preferences")
export class NotificationPreference {
  @PrimaryColumn()
  userId: string;

  @Column({ default: true })
  newCourseAssigned: boolean;

  @Column({ default: true })
  discussionReply: boolean;
}
