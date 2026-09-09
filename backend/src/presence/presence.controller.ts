import { Controller, Post, Req } from "@nestjs/common";
import { PresenceService } from "./presence.service";

// No @Roles(...)/@Public() here — the global KeycloakGuard (see main.ts)
// already requires a valid token, and every logged-in user of any of the 4
// role tiers must send heartbeats (not just admins) so the admin directory
// can see everyone else's online status.
@Controller("presence")
export class PresenceController {
  constructor(private readonly service: PresenceService) {}

  @Post("heartbeat")
  async heartbeat(@Req() req: any): Promise<{ ok: true }> {
    await this.service.heartbeat(req.user.sub);
    return { ok: true };
  }
}
