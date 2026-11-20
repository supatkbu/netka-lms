import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from "@nestjs/common";
import { Observable } from "rxjs";
import { StaffRosterService } from "./staff-roster.service";

// Registered globally in main.ts next to PiiAccessInterceptor. Runs after the
// guards, so req.user.sub is verified. The first request of a user (per
// process) kicks off StaffRosterService.autoClaimIfPending in the background:
// it never delays or fails the request that triggered it.
//
// "claimed" / "already-set" results are remembered for the life of the
// process; anything else (no match yet, needs an admin) is retried after
// RETRY_MS, so a roster update is picked up without a restart.
const RETRY_MS = 10 * 60 * 1000;

@Injectable()
export class StaffAutoClaimInterceptor implements NestInterceptor {
  private readonly logger = new Logger(StaffAutoClaimInterceptor.name);
  private readonly settled = new Set<string>();
  private readonly retryAt = new Map<string, number>();
  private readonly inFlight = new Set<string>();

  constructor(private service: StaffRosterService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const sub: string | undefined = context.switchToHttp().getRequest()?.user?.sub;
    if (sub) this.check(sub);
    return next.handle();
  }

  private check(sub: string): void {
    if (this.settled.has(sub) || this.inFlight.has(sub)) return;
    if ((this.retryAt.get(sub) ?? 0) > Date.now()) return;
    this.inFlight.add(sub);
    this.service
      .autoClaimIfPending(sub)
      .then((result) => {
        if (result.status === "claimed" || result.status === "already-set") this.settled.add(sub);
        else this.retryAt.set(sub, Date.now() + RETRY_MS);
      })
      .catch((err) => {
        this.retryAt.set(sub, Date.now() + RETRY_MS);
        this.logger.warn(`staff auto-claim failed for ${sub}: ${err?.message ?? err}`);
      })
      .finally(() => this.inFlight.delete(sub));
  }
}
