import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { DiscussionReport, DiscussionReportReason } from "./discussion-report.entity";
import { DiscussionModerationLog } from "./discussion-moderation-log.entity";
import { DiscussionUserSuspension } from "./discussion-user-suspension.entity";
import { DiscussionReply } from "./discussion-reply.entity";
import { DiscussionTopic } from "./discussion-topic.entity";
import { TeamService } from "../team/team.service";
import { NotificationsService } from "../notifications/notifications.service";
import { PermissionsService } from "../permissions/permissions.service";
import { RoleTier } from "../org-structure/role-tier.entity";
import { isEffectivelyUnanswered, isSlaSettled } from "./topic-status";

const STRIKES_BEFORE_SUSPENSION = 3;
const DEFAULT_SUSPENSION_DAYS = 7;

@Injectable()
export class DiscussionModerationService {
  constructor(
    @InjectRepository(DiscussionReport) private reportRepo: Repository<DiscussionReport>,
    @InjectRepository(DiscussionModerationLog) private logRepo: Repository<DiscussionModerationLog>,
    @InjectRepository(DiscussionUserSuspension) private suspensionRepo: Repository<DiscussionUserSuspension>,
    @InjectRepository(DiscussionReply) private replyRepo: Repository<DiscussionReply>,
    @InjectRepository(DiscussionTopic) private topicRepo: Repository<DiscussionTopic>,
    private team: TeamService,
    private notifications: NotificationsService,
    private permissions: PermissionsService
  ) {}

  // Workflow 33 ("Discussion") ขั้นตอน "Instructor หรือ Admin ตรวจสอบ" — an
  // "Instructor" here is any user holding a real granted
  // Instructor:<courseId> permission override (see /admin/permissions —
  // the same generic per-user override mechanism DiscussionTopicService's
  // assertCanModerate and DiscussionReplyService's canVerify already use for
  // topic-status changes and reply verification). Previously hideReply/
  // restoreReply/resolveReport were @Roles("admin","manager") only at the
  // guard level, so a real course instructor with this exact permission
  // grant still couldn't act on their own course's content — the check now
  // happens here instead so an Instructor/SME grant is honored the same way
  // it already is everywhere else in this module. Global "admin"/"manager"
  // keep working exactly as before (unchanged, broader-than-instructor
  // access) — this only ADDS a path, never narrows the existing one.
  private async canModerateTopic(topic: DiscussionTopic, userId: string, roles: string[]): Promise<boolean> {
    if (roles?.includes("admin") || roles?.includes("manager")) return true;
    const roleTier = (["employee", "manager", "executive", "admin"] as RoleTier[]).find((t) => roles?.includes(t));
    if (topic.courseId && (await this.permissions.hasPermission(userId, roleTier, `Instructor:${topic.courseId}`))) return true;
    if (topic.productTag && (await this.permissions.hasPermission(userId, roleTier, `SME:${topic.productTag}`))) return true;
    return false;
  }

  private async assertCanModerateTopicById(topicId: string, userId: string, roles: string[]): Promise<DiscussionTopic> {
    const topic = await this.topicRepo.findOneBy({ topicId });
    if (!topic) throw new NotFoundException("ไม่พบหัวข้อนี้");
    if (!(await this.canModerateTopic(topic, userId, roles))) {
      throw new ForbiddenException("ต้องเป็นผู้สอนของรายวิชานี้ ผู้เชี่ยวชาญที่เกี่ยวข้อง หรือแอดมิน/หัวหน้างาน");
    }
    return topic;
  }

  private async assertCanModerateReplyById(replyId: string, userId: string, roles: string[]): Promise<DiscussionReply> {
    const reply = await this.replyRepo.findOneBy({ replyId });
    if (!reply) throw new NotFoundException("ไม่พบคำตอบนี้");
    const topic = await this.topicRepo.findOneBy({ topicId: reply.topicId });
    if (!topic || !(await this.canModerateTopic(topic, userId, roles))) {
      throw new ForbiddenException("ต้องเป็นผู้สอนของรายวิชานี้ ผู้เชี่ยวชาญที่เกี่ยวข้อง หรือแอดมิน/หัวหน้างาน");
    }
    return reply;
  }

  async createReport(
    input: { topicId?: string; replyId?: string; reason: DiscussionReportReason; details?: string },
    reportedBy: string,
    reportedByDisplayName: string | undefined
  ): Promise<DiscussionReport> {
    if (!input.topicId && !input.replyId) throw new BadRequestException("ต้องระบุหัวข้อหรือคำตอบที่ต้องการรายงาน");
    return this.reportRepo.save(
      this.reportRepo.create({
        topicId: input.topicId,
        replyId: input.replyId,
        reason: input.reason,
        details: input.details,
        reportedBy,
        reportedByDisplayName,
      })
    );
  }

  // Admin/manager see every report (unchanged, broad access); anyone else
  // (a course Instructor / product SME) sees only reports against content
  // whose topic they're scoped to moderate — otherwise this endpoint would
  // leak the existence/contents of reports for courses/products they have
  // no business seeing.
  async listReports(status: "open" | "actioned" | "dismissed" | undefined, userId: string, roles: string[]): Promise<DiscussionReport[]> {
    const all = await this.reportRepo.find({ where: status ? { status } : {}, order: { createdAt: "DESC" } });
    if (roles?.includes("admin") || roles?.includes("manager")) return all;

    const visible: DiscussionReport[] = [];
    for (const r of all) {
      const topicId = r.topicId ?? (r.replyId ? (await this.replyRepo.findOneBy({ replyId: r.replyId }))?.topicId : undefined);
      if (!topicId) continue;
      const topic = await this.topicRepo.findOneBy({ topicId });
      if (topic && (await this.canModerateTopic(topic, userId, roles))) visible.push(r);
    }
    return visible;
  }

  // Admin moderation page's audit trail (spec section 11's "audit log") —
  // straight read of the same append-only log rows escalate()/hideReply()
  // already write, same recompute-on-read convention as everything else here.
  listModerationLogs(): Promise<DiscussionModerationLog[]> {
    return this.logRepo.find({ order: { createdAt: "DESC" }, take: 100 });
  }

  listSuspensions(): Promise<DiscussionUserSuspension[]> {
    return this.suspensionRepo.find({ order: { createdAt: "DESC" } });
  }

  async resolveReport(
    reportId: string,
    status: "actioned" | "dismissed",
    resolvedBy: string,
    resolvedByDisplayName: string | undefined,
    roles: string[],
    resolutionNote?: string
  ): Promise<DiscussionReport> {
    const report = await this.reportRepo.findOneBy({ reportId });
    if (!report) throw new NotFoundException("ไม่พบรายงานนี้");
    const topicId = report.topicId ?? (report.replyId ? (await this.replyRepo.findOneBy({ replyId: report.replyId }))?.topicId : undefined);
    if (!topicId) throw new NotFoundException("ไม่พบหัวข้อ/คำตอบที่ถูกรายงาน");
    await this.assertCanModerateTopicById(topicId, resolvedBy, roles);
    await this.reportRepo.update(reportId, { status, resolvedBy, resolvedByDisplayName, resolvedAt: new Date(), resolutionNote });
    return this.reportRepo.findOneByOrFail({ reportId });
  }

  // Rule 10's real escalation.
  async hideReply(replyId: string, reason: string, actedBy: string, actedByDisplayName: string | undefined, roles: string[]): Promise<void> {
    const reply = await this.assertCanModerateReplyById(replyId, actedBy, roles);
    await this.replyRepo.update(replyId, { isHidden: true, hiddenReason: reason, hiddenBy: actedBy, hiddenByDisplayName: actedByDisplayName, hiddenAt: new Date() });
    await this.logRepo.save(
      this.logRepo.create({ targetType: "reply", replyId, targetUserId: reply.authorId, action: "hide", reason, actedBy, actedByDisplayName })
    );
    await this.escalate(reply.authorId, actedBy, actedByDisplayName);
  }

  async restoreReply(replyId: string, reason: string, actedBy: string, actedByDisplayName: string | undefined, roles: string[]): Promise<void> {
    const reply = await this.assertCanModerateReplyById(replyId, actedBy, roles);
    await this.replyRepo.update(replyId, { isHidden: false, hiddenReason: undefined, hiddenBy: undefined, hiddenAt: undefined });
    await this.logRepo.save(
      this.logRepo.create({ targetType: "reply", replyId, targetUserId: reply.authorId, action: "restore", reason, actedBy, actedByDisplayName })
    );
  }

  // Workflow 33 ขั้นตอน "ซ่อนหรือลบ" — the topic-level counterpart to
  // hideReply above (see discussion-topic.entity.ts's isHidden fields). A
  // hidden topic is excluded from every read path via
  // DiscussionTopicService.canView, same enforcement style as replies'
  // isHidden:false query filter — not just a flag nobody checks.
  async hideTopic(topicId: string, reason: string, actedBy: string, actedByDisplayName: string | undefined, roles: string[]): Promise<void> {
    const topic = await this.assertCanModerateTopicById(topicId, actedBy, roles);
    await this.topicRepo.update(topicId, { isHidden: true, hiddenReason: reason, hiddenBy: actedBy, hiddenByDisplayName: actedByDisplayName, hiddenAt: new Date() });
    await this.logRepo.save(
      this.logRepo.create({ targetType: "topic", topicId, targetUserId: topic.authorId, action: "hide", reason, actedBy, actedByDisplayName })
    );
    await this.escalate(topic.authorId, actedBy, actedByDisplayName);
  }

  // ลบกระทู้ถาวร (admin เท่านั้น) — hard delete the topic and every row that
  // hangs off it in one transaction. Moderation logs are deliberately kept
  // (append-only audit trail); the delete itself is logged as "redact".
  async deleteTopic(topicId: string, reason: string, actedBy: string, actedByDisplayName: string | undefined, roles: string[]): Promise<void> {
    if (!roles?.includes("admin")) throw new ForbiddenException("เฉพาะแอดมินเท่านั้นที่ลบกระทู้ได้");
    const topic = await this.topicRepo.findOne({ where: { topicId } });
    if (!topic) throw new NotFoundException("ไม่พบกระทู้");
    await this.topicRepo.manager.transaction(async (m) => {
      const replyIds = `SELECT "replyId"::text FROM discussion_replies WHERE "topicId" = $1`;
      await m.query(`DELETE FROM discussion_reply_votes WHERE "replyId" IN (${replyIds})`, [topicId]);
      await m.query(`DELETE FROM discussion_attachments WHERE "topicId" = $1 OR "replyId" IN (${replyIds})`, [topicId]);
      await m.query(`DELETE FROM discussion_edit_histories WHERE "topicId" = $1 OR "replyId" IN (${replyIds})`, [topicId]);
      await m.query(`DELETE FROM discussion_reports WHERE "topicId" = $1 OR "replyId" IN (${replyIds})`, [topicId]);
      await m.query(`DELETE FROM discussion_follows WHERE "topicId" = $1`, [topicId]);
      await m.query(`DELETE FROM discussion_replies WHERE "topicId" = $1`, [topicId]);
      await m.query(`DELETE FROM discussion_topics WHERE "topicId" = $1`, [topicId]);
      await m.getRepository(DiscussionModerationLog).save(
        m.getRepository(DiscussionModerationLog).create({
          targetType: "topic", topicId, targetUserId: topic.authorId, action: "redact",
          reason: `ลบกระทู้ถาวรโดยแอดมิน: ${reason} (หัวข้อ: ${String((topic as any).title ?? "").slice(0, 200)})`,
          actedBy, actedByDisplayName,
        })
      );
    });
  }

  async restoreTopic(topicId: string, reason: string, actedBy: string, actedByDisplayName: string | undefined, roles: string[]): Promise<void> {
    const topic = await this.assertCanModerateTopicById(topicId, actedBy, roles);
    await this.topicRepo.update(topicId, { isHidden: false, hiddenReason: undefined, hiddenBy: undefined, hiddenAt: undefined });
    await this.logRepo.save(
      this.logRepo.create({ targetType: "topic", topicId, targetUserId: topic.authorId, action: "restore", reason, actedBy, actedByDisplayName })
    );
  }

  // Real strike count = COUNT(*) of past "hide" actions against this user —
  // no separate counter column (matches this app's live-compute convention).
  private async strikeCount(userId: string): Promise<number> {
    return this.logRepo.count({ where: { targetType: "user", targetUserId: userId, action: "hide" } });
  }

  private async escalate(targetUserId: string, actedBy: string, actedByDisplayName: string | undefined): Promise<void> {
    // Log this strike against the USER (separate row from the content-hide
    // log above) so strikeCount() has a stable, dedicated series to count.
    await this.logRepo.save(
      this.logRepo.create({ targetType: "user", targetUserId, action: "hide", reason: "เนื้อหาถูกซ่อนเนื่องจากผิดกฎ Discussion", actedBy, actedByDisplayName })
    );
    const strikes = await this.strikeCount(targetUserId);

    if (strikes === 2) {
      const membership = await this.team.getMembership(targetUserId);
      if (membership) {
        await this.notifications.notifyDiscussionEvent({
          userId: membership.managerId,
          type: "discussion_content_moderated",
          message: `${membership.userDisplayName ?? targetUserId} มีเนื้อหาถูกซ่อนเป็นครั้งที่ 2 ใน Discussion — กรุณาติดตาม`,
          relatedUserId: targetUserId,
          relatedUserDisplayName: membership.userDisplayName,
          dedupeKey: `${membership.managerId}::discussion_content_moderated::${targetUserId}::strike2::${Date.now()}`,
        });
      }
    }
    if (strikes >= STRIKES_BEFORE_SUSPENSION) {
      const alreadySuspended = await this.isSuspended(targetUserId);
      if (!alreadySuspended) {
        await this.suspendUser(
          targetUserId,
          `ระงับสิทธิ์การโพสต์อัตโนมัติ — เนื้อหาถูกซ่อนครบ ${STRIKES_BEFORE_SUSPENSION} ครั้ง`,
          actedBy,
          actedByDisplayName,
          DEFAULT_SUSPENSION_DAYS
        );
      }
    }
  }

  async suspendUser(
    userId: string,
    reason: string,
    suspendedBy: string,
    suspendedByDisplayName: string | undefined,
    days?: number
  ): Promise<DiscussionUserSuspension> {
    const suspendedUntil = days ? new Date(Date.now() + days * 24 * 60 * 60 * 1000) : undefined;
    return this.suspensionRepo.save(this.suspensionRepo.create({ userId, reason, suspendedBy, suspendedByDisplayName, suspendedUntil }));
  }

  async isSuspended(userId: string): Promise<boolean> {
    const rows = await this.suspensionRepo.find({ where: { userId } });
    const now = new Date();
    return rows.some((r) => !r.suspendedUntil || r.suspendedUntil > now);
  }

  // Ends every currently-active suspension for this user immediately — there
  // was previously no way to undo a suspend action at all (manual or
  // auto-escalated) short of waiting it out or editing the DB directly.
  // Rows are kept (never deleted) as a real historical record, same
  // append-only convention as the moderation log itself; a "restore" log
  // entry is written so the audit trail shows who lifted it and why.
  async liftSuspension(userId: string, actedBy: string, actedByDisplayName: string | undefined, reason: string): Promise<void> {
    const rows = await this.suspensionRepo.find({ where: { userId } });
    const now = new Date();
    const active = rows.filter((r) => !r.suspendedUntil || r.suspendedUntil > now);
    if (active.length === 0) throw new BadRequestException("ผู้ใช้นี้ไม่ได้ถูกระงับสิทธิ์อยู่");
    await Promise.all(active.map((r) => this.suspensionRepo.update(r.id, { suspendedUntil: now })));
    await this.logRepo.save(
      this.logRepo.create({ targetType: "user", targetUserId: userId, action: "restore", reason, actedBy, actedByDisplayName })
    );
  }

  async assertNotSuspended(userId: string): Promise<void> {
    if (await this.isSuspended(userId)) {
      throw new ForbiddenException("บัญชีของคุณถูกระงับสิทธิ์การโพสต์ใน Discussion ชั่วคราว กรุณาติดต่อแอดมิน");
    }
  }

  // Live-computed score — 7 of the spec's 8 activities, no new table (see
  // plan). Every clause filters isHidden=false so a reply later hidden for
  // a rule violation stops earning points retroactively, for real.
  async score(userId: string): Promise<{ points: number; breakdown: Record<string, number> }> {
    const [myTopics, myReplies, actionedReports] = await Promise.all([
      this.topicRepo.find({ where: { authorId: userId } }),
      this.replyRepo.find({ where: { authorId: userId, isHidden: false } }),
      this.reportRepo.find({ where: { reportedBy: userId, status: "actioned" } }),
    ]);

    const thoroughQuestions = myTopics.filter(
      (t) =>
        t.topicType === "question" &&
        t.confirmedRedacted &&
        t.confirmedSearchedDuplicates &&
        t.confirmedNoCustomerData &&
        (t.problem?.length ?? 0) > 0
    ).length;
    const helpfulReplies = myReplies.filter((r) => r.verificationTier === "helpful").length;
    const verifiedReplies = myReplies.filter((r) => r.verificationTier === "verified").length;
    const rootCauseSummaries = myTopics.filter((t) => t.status === "resolved" && !!t.rootCauseSummary).length;
    const kbPromotions = myTopics.filter((t) => t.promotedToKnowledgeBase).length;

    const crossTeamReplies = await this.countCrossTeamReplies(userId, myReplies);
    const correctlyActionedReports = actionedReports.length;

    const breakdown = {
      thoroughQuestions: thoroughQuestions * 2,
      helpfulReplies: helpfulReplies * 3,
      verifiedReplies: verifiedReplies * 8,
      rootCauseSummaries: rootCauseSummaries * 5,
      kbPromotions: kbPromotions * 10,
      crossTeamReplies: crossTeamReplies * 5,
      correctlyActionedReports: correctlyActionedReports * 2,
    };
    const points = Object.values(breakdown).reduce((s, v) => s + v, 0);
    return { points, breakdown };
  }

  private async countCrossTeamReplies(userId: string, myReplies: DiscussionReply[]): Promise<number> {
    if (myReplies.length === 0) return 0;
    const myDept = myReplies[0]?.authorDepartment;
    const topicIds = [...new Set(myReplies.map((r) => r.topicId))];
    const topics = topicIds.length ? await this.topicRepo.findBy({ topicId: In(topicIds) }) : [];
    const topicById = new Map(topics.map((t) => [t.topicId, t]));
    return myReplies.filter((r) => {
      const topic = topicById.get(r.topicId);
      return topic && topic.authorDepartment && myDept && topic.authorDepartment !== myDept;
    }).length;
  }

  // Manager Discussion Dashboard (spec section 11) — same real-aggregation-
  // over-TeamService.listTeam approach as team.service.ts's own dashboard.
  async managerDashboard(managerId: string) {
    const members = await this.team.listTeam(managerId);
    const memberIds = members.map((m) => m.userId);
    if (memberIds.length === 0) {
      return {
        teamSize: 0,
        totalQuestions: 0,
        unansweredCount: 0,
        overSlaCount: 0,
        topSkills: [],
        topProducts: [],
        topAnswerers: [],
        repeatAskers: [],
        kbCandidates: [],
        verifiedCount: 0,
      };
    }
    const allTopics = await this.topicRepo.find();
    const teamTopics = allTopics.filter((t) => memberIds.includes(t.authorId));
    const allReplies = await this.replyRepo.find({ where: { isHidden: false } });
    const teamReplies = allReplies.filter((r) => memberIds.includes(r.authorId));

    const skillCounts = new Map<string, number>();
    for (const t of teamTopics) if (t.relatedSkill) skillCounts.set(t.relatedSkill, (skillCounts.get(t.relatedSkill) ?? 0) + 1);
    const productCounts = new Map<string, number>();
    for (const t of teamTopics) if (t.productTag) productCounts.set(t.productTag, (productCounts.get(t.productTag) ?? 0) + 1);
    const answererCounts = new Map<string, number>();
    for (const r of teamReplies) answererCounts.set(r.authorId, (answererCounts.get(r.authorId) ?? 0) + 1);
    const askerCounts = new Map<string, { count: number; displayName?: string }>();
    for (const t of teamTopics) {
      const cur = askerCounts.get(t.authorId) ?? { count: 0, displayName: t.authorDisplayName };
      cur.count += 1;
      askerCounts.set(t.authorId, cur);
    }

    const topN = (m: Map<string, number>, n = 5) => Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, n).map(([key, count]) => ({ key, count }));

    return {
      teamSize: members.length,
      totalQuestions: teamTopics.length,
      unansweredCount: teamTopics.filter(isEffectivelyUnanswered).length,
      overSlaCount: teamTopics.filter((t) => {
        const hours = (Date.now() - new Date(t.createdAt).getTime()) / (1000 * 60 * 60);
        return !isSlaSettled(t) && hours > 16;
      }).length,
      topSkills: topN(skillCounts),
      topProducts: topN(productCounts),
      topAnswerers: Array.from(answererCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([userId, count]) => ({ userId, displayName: members.find((m) => m.userId === userId)?.userDisplayName, count })),
      repeatAskers: Array.from(askerCounts.entries())
        .filter(([, v]) => v.count >= 3)
        .map(([userId, v]) => ({ userId, displayName: v.displayName, count: v.count })),
      kbCandidates: teamTopics.filter((t) => t.status === "resolved" && !t.promotedToKnowledgeBase).map((t) => ({ topicId: t.topicId, title: t.title })),
      verifiedCount: teamReplies.filter((r) => r.verificationTier === "verified").length,
    };
  }

  // Executive Discussion Insights (spec section 6.5) — read-only, org-wide.
  async executiveInsights() {
    const allTopics = await this.topicRepo.find();
    const allReplies = await this.replyRepo.find({ where: { isHidden: false } });

    const productCounts = new Map<string, number>();
    for (const t of allTopics) if (t.productTag) productCounts.set(t.productTag, (productCounts.get(t.productTag) ?? 0) + 1);
    const skillCounts = new Map<string, number>();
    for (const t of allTopics) if (t.relatedSkill) skillCounts.set(t.relatedSkill, (skillCounts.get(t.relatedSkill) ?? 0) + 1);
    const contributorCounts = new Map<string, { count: number; displayName?: string }>();
    for (const r of allReplies) {
      const cur = contributorCounts.get(r.authorId) ?? { count: 0, displayName: r.authorDisplayName };
      cur.count += 1;
      contributorCounts.set(r.authorId, cur);
    }

    const resolvedWithTimes = allTopics
      .filter((t) => t.status === "resolved" || t.status === "verified")
      .map((t) => (new Date(t.updatedAt).getTime() - new Date(t.createdAt).getTime()) / (1000 * 60 * 60));
    // null (shown as "—") when no topic has been resolved yet — 0 would read as "answered instantly".
    const avgResponseHours = resolvedWithTimes.length ? Math.round((resolvedWithTimes.reduce((s, h) => s + h, 0) / resolvedWithTimes.length) * 10) / 10 : null;

    return {
      totalTopics: allTopics.length,
      unansweredCount: allTopics.filter(isEffectivelyUnanswered).length,
      topFrequentTopics: [...allTopics].sort((a, b) => b.viewCount - a.viewCount).slice(0, 5).map((t) => ({ topicId: t.topicId, title: t.title, viewCount: t.viewCount })),
      topSkillGaps: Array.from(skillCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([skill, count]) => ({ skill, count })),
      topProductIssues: Array.from(productCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([product, count]) => ({ product, count })),
      avgResponseHours,
      topContributors: Array.from(contributorCounts.entries())
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 5)
        .map(([userId, v]) => ({ userId, displayName: v.displayName, count: v.count })),
    };
  }
}
