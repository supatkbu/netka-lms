import { BadRequestException, Body, Controller, Get, Injectable, Module, Post, Req } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsNotEmpty, IsOptional, IsString } from "class-validator";
import { Roles } from "../auth/roles.guard";
import { TeamModule } from "../team/team.module";
import { TeamService } from "../team/team.service";
import { NotificationsModule } from "../notifications/notifications.module";
import { NotificationsService } from "../notifications/notifications.service";
import { Announcement } from "./announcement.entity";

class CreateAnnouncementDto {
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsNotEmpty() body: string;
  // JWT (KeycloakGuard) only carries sub/email/roles, no display name — same
  // convention as org-unit.module.ts's CreateCaseStudyDto, frontend sends it
  // from the NextAuth session instead.
  @IsOptional() @IsString() authorDisplayName?: string;
}

@Injectable()
export class AnnouncementsService {
  constructor(
    @InjectRepository(Announcement) private repo: Repository<Announcement>,
    private team: TeamService,
    private notifications: NotificationsService
  ) {}

  async create(managerId: string, dto: CreateAnnouncementDto): Promise<Announcement> {
    const recipients = await this.team.listTeam(managerId);
    // An announcement reaches only the caller's own direct team; with no team
    // there is nobody to send to, so say so instead of saving a "0 คน" record.
    if (recipients.length === 0) {
      throw new BadRequestException("ยังไม่มีลูกทีมที่ขึ้นตรงกับบัญชีนี้ จึงไม่สามารถส่งประกาศได้");
    }

    const saved = await this.repo.save(
      this.repo.create({
        authorId: managerId,
        authorDisplayName: dto.authorDisplayName,
        title: dto.title,
        body: dto.body,
        recipientCount: recipients.length,
      })
    );

    // Fan-out เป็น Notification จริง 1 แถวต่อลูกทีม 1 คน — reuse notification
    // bell ที่มีอยู่แล้วทั้งระบบ แทนสร้างกลไกแจ้งเตือนคู่ขนาน
    await Promise.all(
      recipients.map((member) =>
        this.notifications.notifyAnnouncement({
          userId: member.userId,
          message: `📢 ${dto.title}`,
          relatedUserId: managerId,
          relatedUserDisplayName: dto.authorDisplayName,
          dedupeKey: `${member.userId}::announcement::${saved.announcementId}`,
        })
      )
    );

    return saved;
  }

  listMine(managerId: string): Promise<Announcement[]> {
    return this.repo.find({ where: { authorId: managerId }, order: { createdAt: "DESC" } });
  }

  async listForUser(userId: string): Promise<Announcement[]> {
    const membership = await this.team.getMembership(userId);
    if (!membership) return [];
    return this.repo.find({ where: { authorId: membership.managerId }, order: { createdAt: "DESC" }, take: 20 });
  }
}

// POST /announcements          — หัวหน้างานส่งประกาศถึงทีมตัวเอง (fan-out เป็น notification)
// GET  /announcements/mine     — ประกาศที่หัวหน้างานคนนี้เคยส่ง
// GET  /announcements/for-me   — ประกาศจากหัวหน้างานของผู้ใช้ปัจจุบัน (พนักงาน)
@Controller("announcements")
export class AnnouncementsController {
  constructor(private readonly service: AnnouncementsService) {}

  @Post()
  @Roles("manager", "admin")
  create(@Body() dto: CreateAnnouncementDto, @Req() req: any) {
    return this.service.create(req.user.sub, dto);
  }

  @Get("mine")
  @Roles("manager", "admin")
  mine(@Req() req: any) {
    return this.service.listMine(req.user.sub);
  }

  @Get("for-me")
  forMe(@Req() req: any) {
    return this.service.listForUser(req.user.sub);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Announcement]), TeamModule, NotificationsModule],
  controllers: [AnnouncementsController],
  providers: [AnnouncementsService],
})
export class AnnouncementsModule {}
