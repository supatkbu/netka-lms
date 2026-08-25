import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { MoreThan, Repository } from "typeorm";
import { OrgAuditLog } from "./org-audit-log.entity";
import { ImpersonationAuditLog } from "./impersonation-audit-log.entity";
import { DsrAuditLog } from "./dsr-audit-log.entity";
import { PiiAccessLog } from "./pii-access-log.entity";

// "Viewed"/"exported" events for the same actor+request within this window
// are treated as one continuous look, not re-logged — otherwise an admin
// leaving a DSR detail page open (dashboard polling, accidental refresh)
// would spam the trail with duplicate rows that carry no new information.
// A genuinely new look after this window (e.g. coming back to it the next
// day) still gets its own row.
const VIEW_DEDUP_WINDOW_MS = 5 * 60 * 1000;

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(OrgAuditLog) private repo: Repository<OrgAuditLog>,
    @InjectRepository(ImpersonationAuditLog) private impersonationRepo: Repository<ImpersonationAuditLog>,
    @InjectRepository(DsrAuditLog) private dsrRepo: Repository<DsrAuditLog>,
    @InjectRepository(PiiAccessLog) private piiRepo: Repository<PiiAccessLog>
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

  // Field-change events (status_changed/note_edited/checklist_edited) — one
  // row per field actually changed, silently skipped on a no-op re-save,
  // same convention as record() above for OrgAuditLog.
  async recordDsr(entry: {
    requestId: string;
    action: DsrAuditLog["action"];
    actorUserId: string;
    actorDisplayName?: string;
    oldValue?: string;
    newValue?: string;
  }): Promise<void> {
    if (entry.action !== "created" && entry.action !== "viewed" && entry.action !== "exported") {
      if ((entry.oldValue ?? "") === (entry.newValue ?? "")) return;
    }
    await this.dsrRepo.save(this.dsrRepo.create(entry));
  }

  // "viewed"/"exported" access events — deduped per actor+request within
  // VIEW_DEDUP_WINDOW_MS (see constant above) so repeatedly opening the same
  // request in one sitting doesn't pad the trail.
  async recordDsrAccess(entry: {
    requestId: string;
    action: "viewed" | "exported";
    actorUserId: string;
    actorDisplayName?: string;
  }): Promise<void> {
    const recent = await this.dsrRepo.findOne({
      where: {
        requestId: entry.requestId,
        action: entry.action,
        actorUserId: entry.actorUserId,
        createdAt: MoreThan(new Date(Date.now() - VIEW_DEDUP_WINDOW_MS)),
      },
      order: { createdAt: "DESC" },
    });
    if (recent) return;
    await this.dsrRepo.save(this.dsrRepo.create(entry));
  }

  listDsrHistory(requestId: string): Promise<DsrAuditLog[]> {
    return this.dsrRepo.find({ where: { requestId }, order: { createdAt: "DESC" } });
  }

  // Written by PiiAccessInterceptor for any route tagged @LogsPiiAccess() —
  // access-metadata only (see pii-access-log.entity.ts), one row per
  // request, no dedup (Phase 2's own scope note: this is deliberately
  // narrower-but-simpler than the DSR view-dedup above — every real
  // PII-bearing request is its own access event worth a timestamp).
  async recordPiiAccess(entry: {
    actorUserId: string;
    actorDisplayName?: string;
    targetUserId?: string;
    route: string;
    method: string;
  }): Promise<void> {
    await this.piiRepo.save(this.piiRepo.create(entry));
  }

  listPiiAccess(targetUserId?: string, limit = 200): Promise<PiiAccessLog[]> {
    return this.piiRepo.find({
      where: targetUserId ? { targetUserId } : {},
      order: { createdAt: "DESC" },
      take: limit,
    });
  }
}
