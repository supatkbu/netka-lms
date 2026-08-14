import { Body, Controller, ForbiddenException, Get, NotFoundException, Param, Patch, Req } from "@nestjs/common";
import { NotificationsService } from "./notifications.service";

@Controller("notifications")
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  // Self-or-admin — every route below previously had NO ownership check at
  // all, so any logged-in user could pass ANY OTHER user's userId and read
  // their notifications/preferences, or (worse) silently flip their
  // notification preferences off by PATCHing preferences/:userId directly.
  private assertIsThisUser(userId: string, req: any): void {
    const isAdmin = req?.user?.roles?.includes("admin");
    if (!isAdmin && req?.user?.sub !== userId) {
      throw new ForbiddenException("ดำเนินการแทนผู้อื่นไม่ได้");
    }
  }

  // Must come before ":userId" below — otherwise "preferences" would be
  // swallowed as a literal userId by that route's param matcher.
  @Get("preferences/:userId")
  getPreferences(@Param("userId") userId: string, @Req() req: any) {
    this.assertIsThisUser(userId, req);
    return this.service.getPreferences(userId);
  }

  @Patch("preferences/:userId")
  updatePreferences(
    @Param("userId") userId: string,
    @Body() dto: Partial<{ newCourseAssigned: boolean; discussionReply: boolean }>,
    @Req() req: any
  ) {
    this.assertIsThisUser(userId, req);
    return this.service.updatePreferences(userId, dto);
  }

  @Get(":userId")
  getForUser(@Param("userId") userId: string, @Req() req: any) {
    this.assertIsThisUser(userId, req);
    return this.service.getForUser(userId);
  }

  // The id alone doesn't reveal who owns the notification, so the owner is
  // looked up first and the same self-or-admin check applied against it —
  // previously anyone could mark ANY notification (any user's) as read just
  // by guessing/enumerating ids.
  @Patch(":id/read")
  async markRead(@Param("id") id: string, @Req() req: any) {
    const notification = await this.service.findById(id);
    if (!notification) throw new NotFoundException("ไม่พบการแจ้งเตือนนี้");
    this.assertIsThisUser(notification.userId, req);
    return this.service.markRead(id);
  }
}
