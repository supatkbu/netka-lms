import { SetMetadata } from "@nestjs/common";

// Marks a route (or a whole controller) as serving personal data, so
// PiiAccessInterceptor (registered globally in main.ts, same pattern as
// @Roles()/RolesGuard) writes a pii_access_logs row for it. Deliberately
// opt-in per route rather than "log everything" — see
// pii-access-log.entity.ts's header comment for why.
export const LogsPiiAccess = () => SetMetadata("logsPiiAccess", true);
