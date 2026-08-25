import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

// Append-only audit trail for admin/employee touches to a single PDPA
// data-subject-request (data_subject_requests, pdpa/data-subject-request.entity.ts)
// — modeled directly on org-audit-log.entity.ts (this module's existing
// precedent for "one row per meaningful event, never mutated"). The gap this
// closes: DataSubjectRequest itself only carries a single handledBy/handledAt
// pair (the *last* handler), which is not enough for PDPA scrutiny — a
// regulator/auditor needs the full "who looked at / touched this erasure or
// access request, and when" trail, not just who most recently resolved it.
//
// Actions actually possible on a DSR today (see pdpa.module.ts's
// PdpaController/PdpaService — this enum was designed from that real
// mutation/read surface, not guessed up front):
//   - created         : employee files the request (POST /pdpa/requests)
//   - viewed          : admin opens one request's detail (GET /pdpa/requests/:id)
//   - exported        : admin downloads the full access-request data bundle
//                        (GET /pdpa/requests/:id/export) — the single heaviest
//                        PII exposure event on this table, always logged
//   - status_changed  : admin moves pending/in_progress/completed/rejected
//   - note_edited     : admin adds/edits resolutionNote
//   - checklist_edited: admin marks one erasureChecklist table row done
@Entity("dsr_audit_logs")
export class DsrAuditLog {
  @PrimaryGeneratedColumn("uuid")
  logId: string;

  @Index()
  @Column()
  requestId: string;

  @Column({
    type: "enum",
    enum: ["created", "viewed", "exported", "status_changed", "note_edited", "checklist_edited"],
  })
  action: "created" | "viewed" | "exported" | "status_changed" | "note_edited" | "checklist_edited";

  // Actor is ALWAYS read from the verified JWT (req.user.sub) at the call
  // site, never trusted from the request body — same non-spoofable
  // convention as changedBy on OrgAuditLog / adminUserId on
  // ImpersonationAuditLog, so this trail can't be forged to hide who really
  // looked at a request.
  @Column()
  actorUserId: string;

  @Column({ nullable: true })
  actorDisplayName?: string;

  @Column({ nullable: true })
  oldValue?: string;

  @Column({ nullable: true })
  newValue?: string;

  @CreateDateColumn()
  createdAt: Date;
}
