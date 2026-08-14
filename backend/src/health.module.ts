import { Controller, Get, Module } from "@nestjs/common";
import { Public } from "./auth/public.decorator";

// GET / — a plain, unauthenticated response so hitting the backend URL
// directly in a browser confirms it's alive, instead of a confusing 404/401.
@Controller()
export class HealthController {
  @Public()
  @Get()
  health() {
    return { status: "ok", service: "netka-academy-backend" };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
