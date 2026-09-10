import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from "@nestjs/common";
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Min } from "class-validator";
import { TrainingSessionsService } from "./training-sessions.service";
import { Roles } from "../auth/roles.guard";

// §6 API table (ONSITE_TRAINING_SESSION_DESIGN.md):
//   POST   /training-sessions                                admin
//   PATCH  /training-sessions/:id                             admin
//   DELETE /training-sessions/:id                             admin (already-cancelled rounds only)
//   GET    /training-sessions?lessonId=                       any logged-in user
//   GET    /training-sessions?courseId=                       any logged-in user
//   GET    /training-sessions/admin/open                      admin
//     (courseId added so the course detail page can show every Workshop
//     Lesson's rounds at once, not just one Lesson's — see
//     TrainingSessionsService.listForCourse)
//   POST   /training-sessions/:id/book                        employee
//   DELETE /training-sessions/:id/book                        employee (own booking only)
//   GET    /training-sessions/:id/bookings                    admin
//   PATCH  /training-sessions/:id/bookings/:bookingId/attendance  admin
class CreateSessionDto {
  @IsString()
  @IsNotEmpty()
  courseId: string;

  @IsString()
  @IsNotEmpty()
  lessonId: string;

  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsNotEmpty()
  startAt: string;

  @IsOptional()
  @IsString()
  endAt?: string;

  @IsString()
  @IsNotEmpty()
  location: string;

  // §8 "ที่นั่งกรอกเป็น 0 หรือติดลบ" — validated here, not just at the
  // frontend form.
  @IsInt()
  @Min(1)
  capacity: number;

  // ผู้สอน — free-text, optional (same §3 "no separate entity" philosophy
  // as `location`; see training-session.entity.ts).
  @IsOptional()
  @IsString()
  instructor?: string;

  @IsOptional()
  @IsString()
  createdByDisplayName?: string;
}

class UpdateSessionDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  startAt?: string;

  @IsOptional()
  @IsString()
  endAt?: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  capacity?: number;

  // "" (empty string from the admin clearing the input) is intentionally
  // allowed through here — the service below treats `!== undefined` as
  // "field was submitted", so clearing it is a valid edit, not a no-op.
  @IsOptional()
  @IsString()
  instructor?: string;

  @IsOptional()
  @IsIn(["cancelled"])
  status?: "cancelled";
}

class BookSessionDto {
  @IsOptional()
  @IsString()
  userDisplayName?: string;
}

class MarkAttendanceDto {
  @IsIn(["attended", "no_show"])
  status: "attended" | "no_show";
}

@Controller("training-sessions")
export class TrainingSessionsController {
  constructor(private readonly service: TrainingSessionsService) {}

  @Post()
  @Roles("admin")
  create(@Body() dto: CreateSessionDto, @Req() req: any) {
    return this.service.create({ ...dto, createdBy: req.user.sub, createdByDisplayName: dto.createdByDisplayName ?? req.user?.name });
  }

  @Patch(":id")
  @Roles("admin")
  update(@Param("id") id: string, @Body() dto: UpdateSessionDto) {
    return this.service.update(id, dto);
  }

  // True hard delete — only for rounds already cancelled (service enforces
  // this); use PATCH .../:id {status:"cancelled"} first for a live round.
  @Delete(":id")
  @Roles("admin")
  deleteSession(@Param("id") id: string) {
    return this.service.deleteSession(id);
  }

  @Get("admin/open")
  @Roles("admin")
  listScheduledForAdmin(@Req() req: any) {
    return this.service.listScheduledForAdmin(req.user?.sub);
  }

  // Open to any logged-in user (no @Roles(...) — matches §6's "ทุกคนที่
  // login") since every role needs to be able to see open rounds for a
  // Workshop Lesson they're taking, not just employees. Accepts EITHER
  // lessonId (single Lesson's rounds, used by the in-lesson-player
  // TrainingSessionPicker) OR courseId (every Workshop Lesson's rounds
  // under that course at once, used by the course detail page) — exactly
  // one of the two is expected per call.
  @Get()
  list(@Query("lessonId") lessonId: string, @Query("courseId") courseId: string, @Req() req: any) {
    if (lessonId) return this.service.listForLesson(lessonId, req.user?.sub);
    if (courseId) return this.service.listForCourse(courseId, req.user?.sub);
    throw new BadRequestException("ต้องระบุ lessonId หรือ courseId");
  }

  // No @Roles(...) — open to any logged-in user, same convention as
  // quiz.controller.ts's start/submit and enrollments.controller.ts's
  // create/withdraw: whoever is actually enrolled and taking this Workshop
  // Lesson can book/cancel their own seat, regardless of which role tab
  // they normally work from. userId always comes from the verified JWT
  // (req.user.sub), never a body field a caller could set to someone
  // else's id — same pattern as enrollments.controller.ts's
  // withdraw/updateExamTargetDate.
  @Post(":id/book")
  book(@Param("id") id: string, @Body() dto: BookSessionDto, @Req() req: any) {
    return this.service.book(id, req.user.sub, dto.userDisplayName ?? req.user?.name);
  }

  @Delete(":id/book")
  cancelOwnBooking(@Param("id") id: string, @Req() req: any) {
    return this.service.cancel(id, req.user.sub);
  }

  @Get(":id/bookings")
  @Roles("admin")
  listBookings(@Param("id") id: string) {
    return this.service.listBookings(id);
  }

  @Patch(":id/bookings/:bookingId/attendance")
  @Roles("admin")
  markAttendance(@Param("id") id: string, @Param("bookingId") bookingId: string, @Body() dto: MarkAttendanceDto) {
    return this.service.markAttendance(id, bookingId, dto.status);
  }
}
