import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { MoreThan, Repository } from "typeorm";
import { UserPresence } from "./user-presence.entity";

// A user counts as "online" if their last heartbeat landed within this
// window. Must stay comfortably wider than PresenceHeartbeat.tsx's ~30s
// client-side interval so one dropped/delayed beat doesn't flip someone to
// offline while their tab is still open.
export const ONLINE_WINDOW_MS = 90 * 1000;

@Injectable()
export class PresenceService {
  constructor(@InjectRepository(UserPresence) private repo: Repository<UserPresence>) {}

  // Upsert-on-heartbeat: one row per user, always overwritten with "now",
  // never accumulated history.
  async heartbeat(userId: string): Promise<void> {
    await this.repo.upsert({ userId, lastSeenAt: new Date() }, ["userId"]);
  }

  // Single query, read by PermissionsService.listUsersWithRoles to annotate
  // each real Keycloak user with `online` — the user list itself comes from
  // Keycloak (no local users table), so this returns just the set of ids
  // seen inside the window rather than a literal SQL join.
  async listOnlineUserIds(): Promise<Set<string>> {
    const cutoff = new Date(Date.now() - ONLINE_WINDOW_MS);
    const rows = await this.repo.find({ where: { lastSeenAt: MoreThan(cutoff) }, select: ["userId"] });
    return new Set(rows.map((r) => r.userId));
  }
}
