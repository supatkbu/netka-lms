import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { DiscussionReply } from "./discussion-reply.entity";
import { DiscussionReplyVote } from "./discussion-reply-vote.entity";
import { DiscussionTopic } from "./discussion-topic.entity";
import { DiscussionTopicService } from "./discussion-topic.service";
import { PermissionsService } from "../permissions/permissions.service";
import { NotificationsService } from "../notifications/notifications.service";
import { RoleTier } from "../org-structure/role-tier.entity";
import { scanTextForSecrets } from "./secret-pattern-scanner";
import { sanitizeDiscussionText } from "./discussion-content-sanitizer";

const HELPFUL_VOTES_TO_TIER_UP = 3;

export interface CreateReplyInput {
  body: string;
  answerType: string;
  confidenceLabel: string;
  parentReplyId?: string;
  aiAssisted?: boolean;
  aiAssistedExplanation?: string;
  mentionedUserIds?: string[];
}

@Injectable()
export class DiscussionReplyService {
  constructor(
    @InjectRepository(DiscussionReply) private repo: Repository<DiscussionReply>,
    @InjectRepository(DiscussionReplyVote) private voteRepo: Repository<DiscussionReplyVote>,
    @InjectRepository(DiscussionTopic) private topicRepo: Repository<DiscussionTopic>,
    private topics: DiscussionTopicService,
    private permissions: PermissionsService,
    private notifications: NotificationsService
  ) {}

  async listForTopic(topicId: string, userId: string, roles: string[]): Promise<DiscussionReply[]> {
    const topic = await this.topicRepo.findOneBy({ topicId });
    if (!topic) throw new NotFoundException("ไม่พบหัวข้อนี้");
    if (!(await this.topics.canView(userId, roles, topic))) throw new ForbiddenException("ไม่มีสิทธิ์ดูคำตอบของกระทู้นี้");
    return this.repo.find({ where: { topicId, isHidden: false }, order: { createdAt: "ASC" } });
  }

  async create(
    topicId: string,
    input: CreateReplyInput,
    authorId: string,
    authorDisplayName: string | undefined,
    authorPosition: string | undefined,
    authorDepartment: string | undefined,
    roles: string[] = []
  ): Promise<DiscussionReply> {
    const topic = await this.topicRepo.findOneBy({ topicId });
    if (!topic) throw new NotFoundException("ไม่พบหัวข้อนี้");
    if (!(await this.topics.canView(authorId, roles, topic))) throw new ForbiddenException("ไม่มีสิทธิ์ตอบกระทู้นี้");
    if (topic.status === "closed") throw new BadRequestException("หัวข้อนี้ปิดการสนทนาแล้ว ไม่สามารถตอบเพิ่มได้");

    if (!input.aiAssisted === false && input.aiAssisted && (!input.aiAssistedExplanation || input.aiAssistedExplanation.trim().length < 10)) {
      throw new BadRequestException("กฎข้อ 5 — ถ้าใช้ AI ช่วยตอบ ต้องอธิบายว่าใช้ช่วยส่วนใดด้วยความเข้าใจของตนเอง");
    }
    const secretWarnings = scanTextForSecrets(input.body);
    if (secretWarnings.length > 0) {
      throw new BadRequestException({ message: "พบข้อมูลที่อาจเป็นความลับในคำตอบ กรุณาตรวจสอบก่อนโพสต์", warnings: secretWarnings });
    }

    const reply = await this.repo.save(
      this.repo.create({
        topicId,
        parentReplyId: input.parentReplyId,
        authorId,
        authorDisplayName,
        authorPosition,
        authorDepartment,
        body: sanitizeDiscussionText(input.body, "เนื้อหาคำตอบ")!,
        answerType: input.answerType as any,
        confidenceLabel: input.confidenceLabel as any,
        aiAssisted: !!input.aiAssisted,
        aiAssistedExplanation: input.aiAssistedExplanation,
        mentionedUserIds: input.mentionedUserIds,
      })
    );

    await this.topics.onReplyPosted(topicId, authorId);

    if (topic.authorId !== authorId) {
      await this.notifications.notifyDiscussionEvent({
        userId: topic.authorId,
        type: "discussion_reply",
        message: `${authorDisplayName ?? authorId} ตอบหัวข้อ "${topic.title}" ของคุณ`,
        topicId,
        replyId: reply.replyId,
        relatedUserId: authorId,
        relatedUserDisplayName: authorDisplayName,
        dedupeKey: `${topic.authorId}::discussion_reply::${reply.replyId}`,
      });
    }
    for (const mentionedId of input.mentionedUserIds ?? []) {
      if (mentionedId === authorId) continue;
      await this.notifications.notifyDiscussionEvent({
        userId: mentionedId,
        type: "discussion_mention",
        message: `${authorDisplayName ?? authorId} กล่าวถึงคุณในหัวข้อ "${topic.title}"`,
        topicId,
        replyId: reply.replyId,
        relatedUserId: authorId,
        relatedUserDisplayName: authorDisplayName,
        dedupeKey: `${mentionedId}::discussion_mention::${reply.replyId}`,
      });
    }
    if (input.answerType === "need_more_info") {
      await this.notifications.notifyDiscussionEvent({
        userId: topic.authorId,
        type: "discussion_more_info_requested",
        message: `${authorDisplayName ?? authorId} ขอข้อมูลเพิ่มเติมในหัวข้อ "${topic.title}"`,
        topicId,
        replyId: reply.replyId,
        dedupeKey: `${topic.authorId}::discussion_more_info_requested::${reply.replyId}`,
      });
    }

    return reply;
  }

  async voteHelpful(replyId: string, userId: string): Promise<DiscussionReply> {
    const reply = await this.repo.findOneBy({ replyId });
    if (!reply) throw new NotFoundException("ไม่พบคำตอบนี้");
    const existing = await this.voteRepo.findOneBy({ replyId, userId });
    if (existing) throw new BadRequestException("คุณกดว่ามีประโยชน์ให้คำตอบนี้ไปแล้ว");

    await this.voteRepo.save(this.voteRepo.create({ replyId, userId }));
    const voteCount = await this.voteRepo.count({ where: { replyId } });
    const patch: Partial<DiscussionReply> = { helpfulVotes: voteCount };
    if (voteCount >= HELPFUL_VOTES_TO_TIER_UP && reply.verificationTier === "community") {
      patch.verificationTier = "helpful";
    }
    await this.repo.update(replyId, patch);
    return this.repo.findOneByOrFail({ replyId });
  }

  // The one deliberate exception to this codebase's blanket admin-bypass
  // convention (see discussion-topic.entity.ts's top-level comment and the
  // plan file) — never true for admin-by-role-alone. Only a real granted
  // SME:<product>/Instructor:<course> override satisfies this.
  private async canVerify(userId: string, roles: string[], topic: DiscussionTopic): Promise<{ ok: boolean; productTag?: string }> {
    const roleTier = (["employee", "manager", "executive", "admin"] as RoleTier[]).find((t) => roles?.includes(t));
    if (topic.productTag && (await this.permissions.hasPermission(userId, roleTier, `SME:${topic.productTag}`))) {
      return { ok: true, productTag: topic.productTag };
    }
    if (topic.courseId && (await this.permissions.hasPermission(userId, roleTier, `Instructor:${topic.courseId}`))) {
      return { ok: true, productTag: topic.productTag };
    }
    return { ok: false };
  }

  async verify(replyId: string, userId: string, userDisplayName: string | undefined, roles: string[]): Promise<DiscussionReply> {
    const reply = await this.repo.findOneBy({ replyId });
    if (!reply) throw new NotFoundException("ไม่พบคำตอบนี้");
    const topic = await this.topicRepo.findOneByOrFail({ topicId: reply.topicId });
    const { ok, productTag } = await this.canVerify(userId, roles, topic);
    if (!ok) {
      throw new ForbiddenException(
        "การยืนยันคำตอบทำได้เฉพาะผู้เชี่ยวชาญ (SME) หรือ Instructor ที่ได้รับสิทธิ์จริงสำหรับ Product/รายวิชานี้เท่านั้น — แอดมินเพียงอย่างเดียวไม่มีสิทธิ์นี้"
      );
    }
    await this.repo.update(replyId, {
      verificationTier: "verified",
      verifiedBy: userId,
      verifiedByDisplayName: userDisplayName,
      verifiedByProductTag: productTag,
      verifiedAt: new Date(),
    });
    await this.topics.onReplyVerified(reply.topicId);
    await this.notifications.notifyDiscussionEvent({
      userId: reply.authorId,
      type: "discussion_verified",
      message: `คำตอบของคุณในหัวข้อ "${topic.title}" ได้รับการยืนยันจากผู้เชี่ยวชาญแล้ว`,
      topicId: reply.topicId,
      replyId,
      dedupeKey: `${reply.authorId}::discussion_verified::${replyId}`,
    });
    return this.repo.findOneByOrFail({ replyId });
  }

  async unverify(replyId: string, userId: string, roles: string[]): Promise<DiscussionReply> {
    const reply = await this.repo.findOneBy({ replyId });
    if (!reply) throw new NotFoundException("ไม่พบคำตอบนี้");
    const topic = await this.topicRepo.findOneByOrFail({ topicId: reply.topicId });
    const { ok } = await this.canVerify(userId, roles, topic);
    if (!ok) throw new ForbiddenException("ยกเลิกการยืนยันคำตอบได้เฉพาะผู้เชี่ยวชาญ/Instructor ที่ได้รับสิทธิ์จริงเท่านั้น");
    await this.repo.update(replyId, {
      verificationTier: reply.helpfulVotes >= HELPFUL_VOTES_TO_TIER_UP ? "helpful" : "community",
      verifiedBy: undefined,
      verifiedByDisplayName: undefined,
      verifiedByProductTag: undefined,
      verifiedAt: undefined,
    });
    return this.repo.findOneByOrFail({ replyId });
  }

  // Rule 8 — the topic author picks "the answer that solved it," separate
  // from Tier-3 Verified (which requires a real expert).
  async acceptAsSolution(replyId: string, userId: string, userDisplayName?: string): Promise<DiscussionReply> {
    const reply = await this.repo.findOneBy({ replyId });
    if (!reply) throw new NotFoundException("ไม่พบคำตอบนี้");
    const topic = await this.topicRepo.findOneByOrFail({ topicId: reply.topicId });
    if (topic.authorId !== userId) throw new ForbiddenException("เฉพาะเจ้าของหัวข้อเท่านั้นที่เลือกคำตอบที่ช่วยแก้ปัญหาได้");
    if (topic.status === "closed") throw new BadRequestException("กระทู้นี้ปิดการสนทนาแล้ว");
    await this.topicRepo.update(topic.topicId, {
      acceptedReplyId: replyId,
      acceptedBy: userId,
      acceptedByDisplayName: userDisplayName,
      acceptedAt: new Date(),
      lastActivityAt: new Date(),
    });
    return reply;
  }
}
