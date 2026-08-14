import { BadRequestException, ForbiddenException, Injectable, NotFoundException, OnApplicationBootstrap } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Brackets, Repository } from "typeorm";
import { DiscussionTopic, DiscussionTopicStatus, DiscussionVisibility } from "./discussion-topic.entity";
import { DiscussionEditHistory } from "./discussion-edit-history.entity";
import { TeamService } from "../team/team.service";
import { DepartmentService } from "../department/department.service";
import { EnrollmentsService } from "../enrollments/enrollments.service";
import { CoursesService } from "../courses/courses.module";
import { PermissionsService } from "../permissions/permissions.service";
import { RoleTier } from "../org-structure/role-tier.entity";
import { scanTextForSecrets } from "./secret-pattern-scanner";
import { TopicVectorService } from "../vector/topic-vector.service";

const MIN_FIELD_LENGTH = 15; // rule 3 — rejects "ระบบใช้ไม่ได้ แก้ยังไง"-style too-short questions, for real
const AI_EXPLANATION_MIN_LENGTH = 10;

// Live-computed SLA target per category key (spec section 13, in hours).
// "critical" has no urgency value at all (see discussion-topic.entity.ts) —
// there's no real business-hours-per-category difference beyond this map,
// so it's a small code constant, same precedent as ProfileService's
// POINTS_PER_COURSE.
const SLA_HOURS_BY_CATEGORY: Record<string, number> = {
  general_knowledge: 16, // 2 business days @ 8h
  course_discussion: 8, // 1 business day
  technical_support: 8, // 8 business hours
  project_experience: 4, // 4 business hours
};

export interface CreateTopicInput {
  title: string;
  categoryId: string;
  categoryKey?: string; // used only to gate the "question" structured-form requirement
  topicType?: "question" | "sharing" | "announcement";
  body?: string; // free-form content for "sharing"/"announcement" topics
  courseId?: string;
  chapterId?: string; // "Module" scope (see discussion-topic.entity.ts's comment)
  productTag?: string;
  relatedSkill?: string;
  urgency?: "low" | "normal" | "high";
  visibility?: DiscussionVisibility;
  problem?: string;
  desiredOutcome?: string;
  alreadyTried?: string;
  envProduct?: string;
  envVersion?: string;
  envOS?: string;
  envDatabase?: string;
  envNetwork?: string;
  envBrowserClient?: string;
  envDeploymentType?: string;
  ownHypothesis?: string;
  aiAssisted?: boolean;
  aiAssistedExplanation?: string;
  confirmedRedacted?: boolean;
  confirmedSearchedDuplicates?: boolean;
  confirmedNoCustomerData?: boolean;
  confirmedAiChecked?: boolean;
  confirmedSensitiveReview?: boolean;
}

@Injectable()
export class DiscussionTopicService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(DiscussionTopic) private repo: Repository<DiscussionTopic>,
    @InjectRepository(DiscussionEditHistory) private historyRepo: Repository<DiscussionEditHistory>,
    private team: TeamService,
    private departments: DepartmentService,
    private enrollments: EnrollmentsService,
    private courses: CoursesService,
    private permissions: PermissionsService,
    private topicVectors: TopicVectorService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const topics = await this.repo.createQueryBuilder("t")
      .select(["t.topicId", "t.title", "t.status"])
      .where("t.status <> :draft", { draft: "draft" })
      .andWhere("t.isHidden = false")
      .getMany();
    await this.topicVectors.syncTopics(topics);
  }

  // Rule 2 — live duplicate-title suggestion. The vector database is the
  // primary index; the lexical query remains a fail-safe when that separate
  // service is unavailable so topic creation is never blocked by RAG infra.
  async similarTitles(title: string): Promise<{ topicId: string; title: string; status: DiscussionTopicStatus }[]> {
    if (!title || title.trim().length < 4) return [];
    const candidates = await this.repo.createQueryBuilder("t")
      .select(["t.topicId", "t.title", "t.status"])
      .where("t.status <> :draft", { draft: "draft" })
      .andWhere("t.isHidden = false")
      .getMany();
    await this.topicVectors.syncTopics(candidates);
    const vectorMatches = await this.topicVectors.search(title, 5);
    if (vectorMatches) {
      const byId = new Map(candidates.map((topic) => [topic.topicId, topic]));
      return vectorMatches
        .map((match) => byId.get(match.topicId))
        .filter((topic): topic is DiscussionTopic => !!topic)
        .map((topic) => ({ topicId: topic.topicId, title: topic.title, status: topic.status }));
    }
    const words = title.trim().split(/\s+/).filter((w) => w.length >= 3).slice(0, 4);
    if (words.length === 0) return [];
    const qb = this.repo.createQueryBuilder("t");
    qb.where("t.status <> :draft", { draft: "draft" }).andWhere("t.isHidden = false");
    qb.andWhere(new Brackets((titles) => words.forEach((word, index) => {
      titles.orWhere(`t.title ILIKE :w${index}`, { [`w${index}`]: `%${word}%` });
    })));
    const rows = await qb.orderBy("t.createdAt", "DESC").limit(5).getMany();
    return rows.map((r) => ({ topicId: r.topicId, title: r.title, status: r.status }));
  }

  private validateSecrets(input: CreateTopicInput): string[] {
    const text = [input.body, input.problem, input.desiredOutcome, input.alreadyTried, input.ownHypothesis].filter(Boolean).join("\n");
    return scanTextForSecrets(text);
  }

  private validateStructuredForm(input: CreateTopicInput): void {
    const isQuestion = (input.topicType ?? "question") === "question";
    if (!isQuestion) {
      if (!input.body || input.body.trim().length < MIN_FIELD_LENGTH) {
        throw new BadRequestException(`กรุณาเขียนเนื้อหาอย่างน้อย ${MIN_FIELD_LENGTH} ตัวอักษร`);
      }
      return;
    }
    const fields: [string, string | undefined][] = [
      ["ปัญหาที่พบ", input.problem],
      ["ผลลัพธ์ที่ต้องการ", input.desiredOutcome],
      ["สิ่งที่ตรวจสอบไปแล้ว", input.alreadyTried],
      ["สมมติฐานของผู้ถาม", input.ownHypothesis],
    ];
    for (const [label, value] of fields) {
      if (!value || value.trim().length < MIN_FIELD_LENGTH) {
        throw new BadRequestException(
          `กรุณาอธิบาย "${label}" ให้ละเอียดอย่างน้อย ${MIN_FIELD_LENGTH} ตัวอักษร (กฎข้อ 3 — ห้ามตั้งคำถามสั้นเกินไป)`
        );
      }
    }
    if (!input.confirmedRedacted || !input.confirmedSearchedDuplicates || !input.confirmedNoCustomerData) {
      throw new BadRequestException("กรุณายืนยันรายการตรวจสอบก่อนโพสต์ให้ครบทุกข้อ");
    }
    if (input.aiAssisted && (!input.confirmedAiChecked || !(input.aiAssistedExplanation ?? "").trim() || input.aiAssistedExplanation!.trim().length < AI_EXPLANATION_MIN_LENGTH)) {
      throw new BadRequestException(
        "กฎข้อ 5 — ถ้าใช้ AI ช่วยตอบ ต้องยืนยันว่าตรวจสอบแล้วและอธิบายว่าใช้ AI ช่วยส่วนใดด้วยความเข้าใจของตนเอง"
      );
    }
  }

  async create(
    input: CreateTopicInput,
    authorId: string,
    authorDisplayName: string | undefined,
    asDraft?: boolean
  ): Promise<DiscussionTopic> {
    this.validateStructuredForm(input);

    const secretWarnings = this.validateSecrets(input);
    if (secretWarnings.length > 0 && !input.confirmedSensitiveReview) {
      throw new BadRequestException({
        message: "พบข้อมูลที่อาจเป็นความลับในเนื้อหา กรุณาตรวจสอบก่อนส่งอีกครั้ง (กฎข้อ 4)",
        warnings: secretWarnings,
      });
    }

    const [membership, userDept] = await Promise.all([
      this.team.getMembership(authorId),
      this.departments.getUserDepartment(authorId),
    ]);

    // Never default to company-wide by accident — course chosen -> course,
    // else product chosen -> product_group, else team; explicit caller
    // value always wins.
    const visibility: DiscussionVisibility =
      input.visibility ?? (input.courseId ? "course" : input.productTag ? "product_group" : "team");

    const topic = this.repo.create({
      title: input.title,
      categoryId: input.categoryId,
      topicType: input.topicType ?? "question",
      authorId,
      authorDisplayName,
      authorPosition: membership?.position ?? userDept?.position,
      authorDepartment: userDept?.department,
      authorManagerId: membership?.managerId,
      courseId: input.courseId,
      chapterId: input.chapterId,
      productTag: input.productTag,
      relatedSkill: input.relatedSkill,
      urgency: input.urgency ?? "normal",
      visibility,
      body: input.body,
      problem: input.problem,
      desiredOutcome: input.desiredOutcome,
      alreadyTried: input.alreadyTried,
      envProduct: input.envProduct,
      envVersion: input.envVersion,
      envOS: input.envOS,
      envDatabase: input.envDatabase,
      envNetwork: input.envNetwork,
      envBrowserClient: input.envBrowserClient,
      envDeploymentType: input.envDeploymentType,
      ownHypothesis: input.ownHypothesis,
      aiAssisted: !!input.aiAssisted,
      aiAssistedExplanation: input.aiAssistedExplanation,
      confirmedRedacted: !!input.confirmedRedacted,
      confirmedSearchedDuplicates: !!input.confirmedSearchedDuplicates,
      confirmedNoCustomerData: !!input.confirmedNoCustomerData,
      confirmedAiChecked: !!input.confirmedAiChecked,
      confirmedSensitiveReview: !!input.confirmedSensitiveReview,
      status: asDraft ? "draft" : "unanswered",
      lastActivityAt: new Date(),
    });
    const saved = await this.repo.save(topic);
    if (saved.status !== "draft" && !saved.isHidden) {
      await this.topicVectors.syncTopics([{ topicId: saved.topicId, title: saved.title, status: saved.status }]);
    }
    return saved;
  }

  // Workflow 33 ขั้นตอน "เผยแพร่หัวข้อ" — the real transition out of "draft",
  // separate from create() itself. Author-only (or admin); anyone else
  // trying to publish someone else's draft can't even see it exists yet
  // (see canView's draft short-circuit below) so this check is mostly a
  // second, explicit guarantee rather than the only one.
  async publish(topicId: string, userId: string, roles: string[]): Promise<DiscussionTopic> {
    const topic = await this.repo.findOneBy({ topicId });
    if (!topic) throw new NotFoundException("ไม่พบหัวข้อนี้");
    if (topic.authorId !== userId && !roles?.includes("admin")) {
      throw new ForbiddenException("เฉพาะเจ้าของหัวข้อเท่านั้นที่เผยแพร่ฉบับร่างได้");
    }
    if (topic.status !== "draft") throw new BadRequestException("หัวข้อนี้เผยแพร่ไปแล้ว");
    await this.repo.update(topicId, { status: "unanswered", lastActivityAt: new Date() });
    return this.repo.findOneByOrFail({ topicId });
  }

  // Modeled directly on EnrollmentsService.isVisibleToUser() — 8 of the
  // spec's 9 visibility levels are real; "project" is excluded from the
  // enum entirely (see discussion-topic.entity.ts).
  async canView(userId: string, roles: string[], topic: DiscussionTopic): Promise<boolean> {
    if (topic.authorId === userId) return true;
    if (roles?.includes("admin")) return true;

    // Workflow 33 — a draft hasn't been published yet (see publish()); a
    // hidden topic was taken down by moderation (see
    // DiscussionModerationService.hideTopic). Both checked BEFORE the normal
    // visibility switch below so neither can leak through any visibility
    // level (e.g. "public_company") once the author/admin check above has
    // already failed.
    if (topic.status === "draft") return false;
    if (topic.isHidden) return false;

    switch (topic.visibility) {
      case "public_company":
        return true;
      case "department": {
        const dept = await this.departments.getUserDepartment(userId);
        return !!dept && !!topic.authorDepartment && dept.department === topic.authorDepartment;
      }
      case "team": {
        if (topic.authorManagerId === userId) return true;
        const membership = await this.team.getMembership(userId);
        return !!membership && membership.managerId === topic.authorManagerId;
      }
      case "course":
        return !!topic.courseId && (await this.enrollments.isEnrolled(userId, topic.courseId));
      case "product_group": {
        if (!topic.productTag) return false;
        const allCourses = await this.courses.listAll();
        const taggedCourseIds = new Set(allCourses.filter((c: any) => c.tag === topic.productTag).map((c: any) => c.courseId));
        const myEnrollments = await this.enrollments.findAllForUser(userId);
        return myEnrollments.some((e) => taggedCourseIds.has(e.courseId));
      }
      case "private_support": {
        if (topic.authorManagerId === userId) return true;
        if (topic.productTag) {
          const roleTier = (["employee", "manager", "executive", "admin"] as RoleTier[]).find((t) => roles?.includes(t));
          return this.permissions.hasPermission(userId, roleTier, `SME:${topic.productTag}`);
        }
        return false;
      }
      case "management":
        return roles?.includes("executive") ?? false;
      case "admin_only":
        return false; // already covered by the admin check above
      default:
        return false;
    }
  }

  async listVisible(
    userId: string,
    roles: string[],
    filters: { categoryId?: string; courseId?: string; productTag?: string; mine?: boolean }
  ): Promise<DiscussionTopic[]> {
    const all = await this.repo.find({ order: { isPinned: "DESC", lastActivityAt: "DESC" } });
    const visible: DiscussionTopic[] = [];
    for (const t of all) {
      if (filters.mine && t.authorId !== userId) continue;
      if (filters.categoryId && t.categoryId !== filters.categoryId) continue;
      if (filters.courseId && t.courseId !== filters.courseId) continue;
      if (filters.productTag && t.productTag !== filters.productTag) continue;
      if (await this.canView(userId, roles, t)) visible.push(t);
    }
    return visible;
  }

  async getById(topicId: string, userId: string, roles: string[]): Promise<DiscussionTopic> {
    const topic = await this.repo.findOneBy({ topicId });
    if (!topic) throw new NotFoundException("ไม่พบหัวข้อนี้");
    if (!(await this.canView(userId, roles, topic))) {
      throw new ForbiddenException("คุณไม่มีสิทธิ์ดูหัวข้อนี้");
    }
    await this.repo.update(topicId, { viewCount: topic.viewCount + 1 });
    return { ...topic, viewCount: topic.viewCount + 1 };
  }

  isOverSla(topic: DiscussionTopic, categoryKey: string): { isOverSla: boolean; hoursElapsed: number; slaHours: number } {
    const slaHours = SLA_HOURS_BY_CATEGORY[categoryKey] ?? 16;
    const hoursElapsed = (Date.now() - new Date(topic.createdAt).getTime()) / (1000 * 60 * 60);
    const settled = topic.status === "resolved" || topic.status === "closed";
    return { isOverSla: !settled && hoursElapsed > slaHours, hoursElapsed: Math.round(hoursElapsed * 10) / 10, slaHours };
  }

  private async assertCanModerate(topic: DiscussionTopic, userId: string, roles: string[]): Promise<void> {
    if (roles?.includes("admin")) return;
    if (topic.authorManagerId === userId) return;
    const roleTier = (["employee", "manager", "executive", "admin"] as RoleTier[]).find((t) => roles?.includes(t));
    if (topic.productTag && (await this.permissions.hasPermission(userId, roleTier, `SME:${topic.productTag}`))) return;
    if (topic.courseId && (await this.permissions.hasPermission(userId, roleTier, `Instructor:${topic.courseId}`))) return;
    throw new ForbiddenException("ต้องเป็นเจ้าของหัวข้อ หัวหน้างานของผู้ถาม ผู้เชี่ยวชาญที่เกี่ยวข้อง หรือแอดมิน");
  }

  async setStatus(topicId: string, status: DiscussionTopicStatus, userId: string, roles: string[]): Promise<DiscussionTopic> {
    const topic = await this.repo.findOneBy({ topicId });
    if (!topic) throw new NotFoundException("ไม่พบหัวข้อนี้");
    // A draft must go through publish() specifically — otherwise setting
    // ANY other status here would silently make it visible to everyone per
    // its visibility level (canView only special-cases status==="draft"),
    // completely bypassing the real "เผยแพร่หัวข้อ" step.
    if (topic.status === "draft") throw new BadRequestException("กรุณาเผยแพร่กระทู้นี้ก่อน (ยังเป็นฉบับร่างอยู่)");
    await this.assertCanModerate(topic, userId, roles);
    await this.repo.update(topicId, { status, lastActivityAt: new Date() });
    return this.repo.findOneByOrFail({ topicId });
  }

  async resolve(
    topicId: string,
    rootCauseSummary: string,
    acceptedReplyId: string | undefined,
    userId: string,
    roles: string[]
  ): Promise<DiscussionTopic> {
    const topic = await this.repo.findOneBy({ topicId });
    if (!topic) throw new NotFoundException("ไม่พบหัวข้อนี้");
    if (topic.status === "draft") throw new BadRequestException("กรุณาเผยแพร่กระทู้นี้ก่อนจึงจะสรุปผลได้ (ยังเป็นฉบับร่างอยู่)");
    if (topic.authorId !== userId && !roles?.includes("admin")) {
      throw new ForbiddenException("เฉพาะเจ้าของหัวข้อเท่านั้นที่สรุปผลได้ (กฎข้อ 8)");
    }
    if (!rootCauseSummary || rootCauseSummary.trim().length < MIN_FIELD_LENGTH) {
      throw new BadRequestException("กรุณาเขียนสรุป Root Cause ให้ละเอียดก่อนปิดเป็นแก้ไขปัญหาแล้ว (กฎข้อ 8)");
    }
    await this.repo.update(topicId, {
      status: "resolved",
      rootCauseSummary: rootCauseSummary.trim(),
      acceptedReplyId,
      lastActivityAt: new Date(),
    });
    return this.repo.findOneByOrFail({ topicId });
  }

  async close(topicId: string, userId: string, roles: string[]): Promise<DiscussionTopic> {
    const topic = await this.repo.findOneBy({ topicId });
    if (!topic) throw new NotFoundException("ไม่พบหัวข้อนี้");
    if (topic.status === "draft") throw new BadRequestException("กระทู้นี้ยังเป็นฉบับร่าง ยังไม่ได้เผยแพร่");
    const isAuthor = topic.authorId === userId;
    if (isAuthor && topic.status === "resolved") {
      // employee-level right: close own resolved topic
    } else {
      await this.assertCanModerate(topic, userId, roles);
    }
    await this.repo.update(topicId, { status: "closed" });
    return this.repo.findOneByOrFail({ topicId });
  }

  async reopen(topicId: string, userId: string, roles: string[]): Promise<DiscussionTopic> {
    if (!roles?.includes("admin")) throw new ForbiddenException("เปิดหัวข้อที่ปิดแล้วอีกครั้งได้เฉพาะแอดมิน");
    await this.repo.update(topicId, { status: "unanswered" });
    return this.repo.findOneByOrFail({ topicId });
  }

  async pin(topicId: string, isPinned: boolean, userId: string, roles: string[]): Promise<DiscussionTopic> {
    const topic = await this.repo.findOneBy({ topicId });
    if (!topic) throw new NotFoundException("ไม่พบหัวข้อนี้");
    await this.assertCanModerate(topic, userId, roles);
    await this.repo.update(topicId, { isPinned });
    return this.repo.findOneByOrFail({ topicId });
  }

  async promoteToKnowledgeBase(topicId: string, userId: string, userDisplayName: string | undefined, roles: string[]): Promise<DiscussionTopic> {
    const topic = await this.repo.findOneBy({ topicId });
    if (!topic) throw new NotFoundException("ไม่พบหัวข้อนี้");
    await this.assertCanModerate(topic, userId, roles);
    await this.repo.update(topicId, {
      promotedToKnowledgeBase: true,
      promotedToKBBy: userId,
      promotedToKBByDisplayName: userDisplayName,
      promotedToKBAt: new Date(),
    });
    return this.repo.findOneByOrFail({ topicId });
  }

  async recordEditHistory(topicId: string, editedBy: string, editedByDisplayName: string | undefined, previousSnapshot: Record<string, any>): Promise<void> {
    await this.historyRepo.save(this.historyRepo.create({ topicId, editedBy, editedByDisplayName, previousSnapshot }));
  }

  // Called by DiscussionReplyService whenever a real reply is posted —
  // auto unanswered->answered on the first non-author reply (rule/status
  // machine, no manual "set status" action for this transition).
  async onReplyPosted(topicId: string, replyAuthorId: string): Promise<void> {
    const topic = await this.repo.findOneBy({ topicId });
    if (!topic) return;
    const patch: Partial<DiscussionTopic> = { replyCount: topic.replyCount + 1, lastActivityAt: new Date() };
    if (topic.status === "unanswered" && replyAuthorId !== topic.authorId) patch.status = "answered";
    await this.repo.update(topicId, patch);
  }

  // Called whenever a reply reaches Tier-3 verified — auto answered->verified.
  async onReplyVerified(topicId: string): Promise<void> {
    const topic = await this.repo.findOneBy({ topicId });
    if (!topic) return;
    if (topic.status === "answered" || topic.status === "unanswered" || topic.status === "under_review" || topic.status === "needs_expert") {
      await this.repo.update(topicId, { status: "verified" });
    }
  }

  findById(topicId: string): Promise<DiscussionTopic | null> {
    return this.repo.findOneBy({ topicId });
  }
}
