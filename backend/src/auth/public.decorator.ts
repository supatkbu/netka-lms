import { SetMetadata } from "@nestjs/common";

// Usage: @Public() on a controller method to skip the global KeycloakGuard —
// e.g. health checks that load balancers / uptime monitors hit without a token.
export const IS_PUBLIC_KEY = "isPublic";
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
