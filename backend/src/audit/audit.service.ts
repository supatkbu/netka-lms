import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { OrgAuditLog } from "./org-audit-log.entity";
import { ImpersonationAuditLog } from "./impersonation-audit-log.entity";

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(OrgAuditLog) private repo: Repository<OrgAuditLog>,
    @InjectRepository(ImpersonationAuditLog) private impersonationRepo: Repository<ImpersonationAuditLog>
  ) {}

  // Silently skips a no-op change (oldValue === newValue) — e.g. re-saving
  // the same department without actually changing anything shouldn't pad
  // the audit trail with rows that carry no real information.
  async record(entry: {
    targetUserId: string;
    targetUserDisplayName?: string;
    field: OrgAuditLog["field"];
    oldValue?: string;
    newValue?: string;
    changedBy: string;
    changedByDisplayName?: string;
  }): Promise<void> {
    if ((entry.oldValue ?? "") === (entry.newValue ?? "")) return;
    await this.repo.save(this.repo.create(entry));
  }

  listForUser(userId: string): Promise<OrgAuditLog[]> {
    return this.repo.find({ where: { targetUserId: userId }, order: { createdAt: "DESC" } });
  }

  // One row per employee switch in the "view as" preview (see
  // impersonation-audit-log.entity.ts) — no dedup/no-op skip here unlike
  // record() above, since re-selecting the same employee later in a new
  // session (or switching away and back) is itself a real, separate access
  // worth a fresh timestamp.
  async recordImpersonation(entry: {
    adminUserId: string;
    adminDisplayName?: string;
    targetUserId: string;
    targetDisplayName?: string;
    route?: string;
  }): Promise<void> {
    await this.impersonationRepo.save(this.impersonationRepo.create(entry));
  }

  listImpersonation(limit = 200): Promise<ImpersonationAuditLog[]> {
    return this.impersonationRepo.find({ order: { createdAt: "DESC" }, take: limit });
  }
}
