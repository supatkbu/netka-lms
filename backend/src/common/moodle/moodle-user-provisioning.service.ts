import { Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { MoodleUserLink } from "./moodle-user-link.entity";
import { MoodleClient } from "./moodle.client";
import { KeycloakAdminClient } from "../keycloak/keycloak-admin.client";

// Moodle usernames only allow lowercase letters, digits, and a small set of
// punctuation — Keycloak usernames (often an email or "Firstname.Lastname")
// don't reliably satisfy that as-is.
function sanitizeMoodleUsername(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9._-]/g, "");
}

// The Keycloak↔Moodle user bridge this app didn't have (see
// EnrollmentsService.tryEnrolInMoodle's old comment) — resolves a Keycloak
// user id to the Moodle-internal integer user id that Moodle's enrolment/
// completion web services actually require, creating a Moodle "shadow"
// account on first use if none exists yet. Cached in MoodleUserLink so this
// only ever calls out to Moodle/Keycloak once per user.
@Injectable()
export class MoodleUserProvisioningService {
  private readonly logger = new Logger(MoodleUserProvisioningService.name);

  constructor(
    @InjectRepository(MoodleUserLink) private linkRepo: Repository<MoodleUserLink>,
    private moodle: MoodleClient,
    private keycloakAdmin: KeycloakAdminClient
  ) {}

  async getOrCreateMoodleUserId(userId: string): Promise<number> {
    const cached = await this.linkRepo.findOneBy({ userId });
    if (cached) return cached.moodleUserId;

    const kcUser = await this.keycloakAdmin.getUser(userId);
    if (!kcUser) throw new Error(`ไม่พบผู้ใช้ ${userId} ใน Keycloak สำหรับ provision Moodle`);

    let moodleUserId = kcUser.email ? (await this.moodle.getUserByField("email", kcUser.email))?.id : undefined;
    if (!moodleUserId && kcUser.username) {
      moodleUserId = (await this.moodle.getUserByField("username", sanitizeMoodleUsername(kcUser.username)))?.id;
    }

    if (!moodleUserId) {
      const username = sanitizeMoodleUsername(kcUser.username || kcUser.email?.split("@")[0] || userId);
      moodleUserId = await this.moodle.createUser({
        username,
        email: kcUser.email || `${username}@netka.invalid`,
        firstname: kcUser.firstName || kcUser.username || "-",
        lastname: kcUser.lastName || "-",
      });
      this.logger.log(`Provisioned Moodle shadow account #${moodleUserId} (${username}) for Keycloak user ${userId}`);
    }

    await this.linkRepo.save({ userId, moodleUserId });
    return moodleUserId;
  }
}
