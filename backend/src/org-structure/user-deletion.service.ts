import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, LessThanOrEqual, Repository } from "typeorm";
import { AuditService } from "../audit/audit.service";
import { KeycloakAdminClient } from "../common/keycloak/keycloak-admin.client";
import { UserDeletionRequest } from "./user-deletion-request.entity";

export const USER_DELETION_GRACE_MS = 15 * 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 15 * 60 * 1000;
const STALE_PROCESSING_MS = 30 * 60 * 1000;

export interface UserDeletionSummary {
  userId: string;
  status: "pending" | "processing";
  requestedAt: Date;
  scheduledFor: Date;
}

@Injectable()
export class UserDeletionService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(UserDeletionService.name);
  private sweepTimer?: ReturnType<typeof setInterval>;

  constructor(
    @InjectRepository(UserDeletionRequest) private readonly repo: Repository<UserDeletionRequest>,
    private readonly keycloak: KeycloakAdminClient,
    private readonly audit: AuditService
  ) {}

  onApplicationBootstrap(): void {
    void this.processDueDeletions().catch((error) =>
      this.logger.error(`Initial user-deletion sweep failed: ${error instanceof Error ? error.message : String(error)}`)
    );
    this.sweepTimer = setInterval(() => {
      void this.processDueDeletions().catch((error) =>
        this.logger.error(`User-deletion sweep failed: ${error instanceof Error ? error.message : String(error)}`)
      );
    }, SWEEP_INTERVAL_MS);
    this.sweepTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  async listPending(): Promise<UserDeletionSummary[]> {
    const rows = await this.repo.find({
      where: { status: In(["pending", "processing"]) },
      order: { scheduledFor: "ASC" },
    });
    return rows.map((row) => ({
      userId: row.userId,
      status: row.status as "pending" | "processing",
      requestedAt: row.requestedAt,
      scheduledFor: row.scheduledFor,
    }));
  }

  async getPending(userId: string): Promise<UserDeletionRequest | null> {
    return this.repo.findOne({ where: { userId, status: In(["pending", "processing"]) } });
  }

  async schedule(
    userId: string,
    requestedBy: string,
    requestedByDisplayName?: string,
    targetUserDisplayName?: string,
    now = new Date()
  ): Promise<UserDeletionSummary> {
    if (userId === requestedBy) {
      throw new BadRequestException("ไม่สามารถตั้งเวลาลบบัญชีของตนเองได้");
    }

    const user = await this.keycloak.getUser(userId);
    if (!user) throw new NotFoundException(`ไม่พบผู้ใช้นี้ใน Keycloak (userId: ${userId})`);

    const existing = await this.repo.findOneBy({ userId });
    if (existing?.status === "pending") {
      await this.keycloak.setUserEnabled(userId, false);
      await this.keycloak.logoutUser(userId);
      return this.toSummary(existing);
    }
    if (existing?.status === "processing") {
      throw new ConflictException("บัญชีนี้กำลังอยู่ในขั้นตอนลบ ไม่สามารถเปลี่ยนสถานะได้");
    }

    const roles = await this.keycloak.getUserRealmRoles(userId);
    if (roles.includes("admin")) {
      const admins = await this.keycloak.listUsersWithRole("admin");
      const otherEnabledAdmins = admins.filter((admin) => admin.id !== userId && (admin.enabled ?? true));
      if (otherEnabledAdmins.length === 0) {
        throw new BadRequestException("ไม่สามารถลบผู้ดูแลระบบคนสุดท้ายได้");
      }
    }

    const request = this.repo.create({
      ...(existing ?? {}),
      userId,
      targetUserDisplayName,
      status: "pending",
      wasEnabled: user.enabled ?? true,
      requestedBy,
      requestedByDisplayName,
      requestedAt: now,
      scheduledFor: new Date(now.getTime() + USER_DELETION_GRACE_MS),
      processingStartedAt: null,
      completedAt: null,
      cancelledAt: null,
      attemptCount: 0,
      lastError: null,
    });

    const saved = await this.repo.save(request);
    try {
      await this.keycloak.setUserEnabled(userId, false);
      await this.keycloak.logoutUser(userId);
    } catch (error) {
      try {
        await this.keycloak.setUserEnabled(userId, user.enabled ?? true);
      } catch (rollbackError) {
        throw new Error(
          `ตั้งเวลาลบไม่สมบูรณ์และคืนสถานะบัญชีไม่สำเร็จ คำขอลบยังถูกเก็บไว้เพื่อความปลอดภัย: ${
            rollbackError instanceof Error ? rollbackError.message : String(rollbackError)
          }`
        );
      }
      if (existing) await this.repo.save(existing);
      else await this.repo.delete({ userId });
      throw error;
    }

    await this.audit.record({
      targetUserId: userId,
      targetUserDisplayName,
      field: "accountStatus",
      oldValue: saved.wasEnabled ? "active" : "deactivated",
      newValue: `pending_deletion:${saved.scheduledFor.toISOString()}`,
      changedBy: requestedBy,
      changedByDisplayName: requestedByDisplayName,
    });
    return this.toSummary(saved);
  }

  async cancel(
    userId: string,
    changedBy: string,
    changedByDisplayName?: string,
    targetUserDisplayName?: string,
    now = new Date()
  ): Promise<{ userId: string; enabled: boolean; status: "cancelled" }> {
    const request = await this.repo.findOneBy({ userId });
    if (!request || request.status === "cancelled" || request.status === "completed") {
      throw new NotFoundException("ไม่พบคำขอลบผู้ใช้ที่ยังยกเลิกได้");
    }
    if (request.status === "processing") {
      throw new ConflictException("บัญชีนี้กำลังอยู่ในขั้นตอนลบ ไม่สามารถยกเลิกได้");
    }

    const user = await this.keycloak.getUser(userId);
    if (!user) throw new NotFoundException(`ไม่พบผู้ใช้นี้ใน Keycloak (userId: ${userId})`);

    await this.keycloak.setUserEnabled(userId, request.wasEnabled);
    request.status = "cancelled";
    request.cancelledAt = now;
    request.processingStartedAt = null;
    request.lastError = null;
    try {
      await this.repo.save(request);
    } catch (error) {
      await this.keycloak.setUserEnabled(userId, false).catch(() => undefined);
      throw error;
    }

    await this.audit.record({
      targetUserId: userId,
      targetUserDisplayName: targetUserDisplayName ?? request.targetUserDisplayName,
      field: "accountStatus",
      oldValue: `pending_deletion:${request.scheduledFor.toISOString()}`,
      newValue: request.wasEnabled ? "active" : "deactivated",
      changedBy,
      changedByDisplayName,
    });
    return { userId, enabled: request.wasEnabled, status: "cancelled" };
  }

  async processDueDeletions(now = new Date()): Promise<number> {
    await this.repo.update(
      {
        status: "processing",
        processingStartedAt: LessThanOrEqual(new Date(now.getTime() - STALE_PROCESSING_MS)),
      },
      { status: "pending", processingStartedAt: null }
    );

    const due = await this.repo.find({ where: { status: "pending", scheduledFor: LessThanOrEqual(now) } });
    let completed = 0;

    for (const request of due) {
      const claimed = await this.repo.update(
        { userId: request.userId, status: "pending", scheduledFor: LessThanOrEqual(now) },
        {
          status: "processing",
          processingStartedAt: now,
          attemptCount: () => '"attemptCount" + 1',
          lastError: null,
        }
      );
      if (claimed.affected !== 1) continue;

      try {
        await this.keycloak.deleteUser(request.userId);
        await this.audit.record({
          targetUserId: request.userId,
          targetUserDisplayName: request.targetUserDisplayName,
          field: "accountStatus",
          oldValue: `pending_deletion:${request.scheduledFor.toISOString()}`,
          newValue: "deleted",
          changedBy: "system:user-deletion-retention",
          changedByDisplayName: "ระบบอัตโนมัติ",
        });
        await this.repo.update(
          { userId: request.userId, status: "processing" },
          { status: "completed", completedAt: now, processingStartedAt: null, lastError: null }
        );
        completed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message.slice(0, 2000) : String(error).slice(0, 2000);
        await this.repo.update(
          { userId: request.userId, status: "processing" },
          { status: "pending", processingStartedAt: null, lastError: message }
        );
        this.logger.error(`Unable to finalize deletion for user ${request.userId}: ${message}`);
      }
    }
    return completed;
  }

  private toSummary(row: UserDeletionRequest): UserDeletionSummary {
    return {
      userId: row.userId,
      status: row.status as "pending" | "processing",
      requestedAt: row.requestedAt,
      scheduledFor: row.scheduledFor,
    };
  }
}
