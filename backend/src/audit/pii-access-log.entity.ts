import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

// Access-metadata-only log for routes that actually serve personal data
// (profile, org/HR, enrollment/progress-for-a-specific-user, PDPA DSR) —
// written by PiiAccessInterceptor (pii-access.interceptor.ts) for any route
// tagged @LogsPiiAccess(), NOT for every request (that would be noisy/
// expensive and isn't what PDPA scrutiny needs). Deliberately does NOT store
// request/response bodies — logging the actual PII payload here would just
// recreate the same PII-storage problem this table exists to make
// accountable. Just who looked at whose data, via what route, and when.
@Entity("pii_access_logs")
export class PiiAccessLog {
  @PrimaryGeneratedColumn("uuid")
  logId: string;

  @Column()
  actorUserId: string;

  @Column({ nullable: true })
  actorDisplayName?: string;

  // Only set when the route is scoped to one specific person (a :userId/:id
  // path param) — null for routes that return a caller's own data (e.g.
  // GET /pdpa/requests/mine) or an aggregate/bulk list, where there's no
  // single "target" to attribute.
  @Index()
  @Column({ nullable: true })
  targetUserId?: string;

  // Templated path (e.g. "/profile/:userId/summary"), not the raw URL with
  // real ids substituted in — keeps this column low-cardinality and
  // groupable for review, same reasoning as using req.route.path over
  // req.originalUrl.
  @Column()
  route: string;

  @Column()
  method: string;

  @CreateDateColumn()
  createdAt: Date;
}
