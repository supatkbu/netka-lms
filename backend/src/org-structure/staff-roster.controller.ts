import { Controller, Get, Query } from "@nestjs/common";
import { Roles } from "../auth/roles.guard";
import { StaffRosterService } from "./staff-roster.service";

// GET /staff-roster/new-logins?days=14 — admin-only list of people who signed
// in for the first time recently, with what is still missing for each.
@Controller("staff-roster")
export class StaffRosterController {
  constructor(private readonly service: StaffRosterService) {}

  @Get("new-logins")
  @Roles("admin")
  newLogins(@Query("days") days?: string) {
    const n = Number(days);
    return this.service.recentFirstLogins(Number.isFinite(n) && n > 0 ? n : 14);
  }
}
