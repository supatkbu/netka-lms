import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

export type DiscussionTopicType = "question" | "sharing" | "announcement";

// Deliberately has NO "critical" value — this app has no real incident/
// support-ticket system to hand a critical issue off to, so Discussion must
// never look like a valid place to report one (see the spec's own SLA
// section 13: "Discussion ไม่ควรใช้แทน Incident Management"). The new-topic
// form points critical issues at the real support process instead.
export type DiscussionUrgency = "low" | "normal" | "high";

// 8 of the spec's 9 visibility levels — "project" is deliberately excluded
// (not just unenforced): no Project/ProjectMembership entity exists
// anywhere in this codebase, so a "project" value would either resolve to
// "visible to nobody" or a fake always-true check, both worse than leaving
// it out of the enum until a real Project concept exists elsewhere in the app.
export type DiscussionVisibility =
  | "public_company"
  | "department"
  | "team"
  | "course"
  | "product_group"
  | "private_support"
  | "management"
  | "admin_only";

// 7 real lifecycle states (see discussion-topic.service.ts for the
// transition rules). "Pinned" and "Announcement" from the spec's 9 listed
// statuses are deliberately NOT extra enum values here — they're
// orthogonal display attributes (isPinned boolean; announcement is derived
// from category key "announcement"), not states a topic passes through.
//
// "draft" — Workflow 33 ("Discussion") ขั้นตอน "เผยแพร่หัวข้อ": a topic saved
// as draft is only ever visible to its own author (see
// DiscussionTopicService.canView) until DiscussionTopicService.publish()
// moves it to "unanswered" — creation and publication are now two separate,
// real steps instead of every topic being live the instant it's created.
export type DiscussionTopicStatus =
  | "draft"
  | "unanswered"
  | "under_review"
  | "answered"
  | "verified"
  | "needs_expert"
  | "resolved"
  | "closed";

@Entity("discussion_topics")
export class DiscussionTopic {
  @PrimaryGeneratedColumn("uuid")
  topicId: string;

  @Column()
  title: string;

  @Column()
  categoryId: string;

  @Column({ type: "enum", enum: ["question", "sharing", "announcement"], default: "question" })
  topicType: DiscussionTopicType;

  // Denormalized at creation time — no user directory exists anywhere in
  // this app (see FeedbackNote/TeamMembership's identical convention), and
  // authorManagerId/authorDepartment are what canView() checks visibility
  // against without a live lookup on every read.
  @Column()
  authorId: string;

  @Column({ nullable: true })
  authorDisplayName?: string;

  @Column({ nullable: true })
  authorPosition?: string;

  @Column({ nullable: true })
  authorDepartment?: string;

  @Column({ nullable: true })
  authorManagerId?: string;

  @Column({ nullable: true })
  courseId?: string;

  // Workflow 33 ("Discussion") ขั้นตอน "เลือก Course หรือ Module" — this app
  // has no separate "Module" entity anywhere; a course's Chapter (see
  // content/chapter.entity.ts) is the closest existing concept to "Module"
  // (a course is made of chapters, same as the spec's Course > Module
  // hierarchy), so scoping a topic to one reuses that real entity instead of
  // inventing a parallel one. Optional and only meaningful alongside
  // courseId — a chapter without its course doesn't disambiguate anything.
  @Column({ nullable: true })
  chapterId?: string;

  // Free string matching CourseMeta.tag / CompetencySkill "Product
  // Knowledge" names (NDPP/NLG/NSDX/...) — no first-class Product entity
  // exists anywhere in this app, so this is the same real join key the
  // rest of the app already uses for "product."
  @Column({ nullable: true })
  productTag?: string;

  @Column({ nullable: true })
  relatedSkill?: string;

  @Column({ type: "enum", enum: ["low", "normal", "high"], default: "normal" })
  urgency: DiscussionUrgency;

  @Column({
    type: "enum",
    enum: ["public_company", "department", "team", "course", "product_group", "private_support", "management", "admin_only"],
    default: "team",
  })
  visibility: DiscussionVisibility;

  @Column({
    type: "enum",
    enum: ["draft", "unanswered", "under_review", "answered", "verified", "needs_expert", "resolved", "closed"],
    default: "unanswered",
  })
  status: DiscussionTopicStatus;

  @Column({ default: false })
  isPinned: boolean;

  @Column({ nullable: true })
  acceptedReplyId?: string;

  @Column({ nullable: true })
  acceptedBy?: string;

  @Column({ nullable: true })
  acceptedByDisplayName?: string;

  @Column({ type: "timestamp", nullable: true })
  acceptedAt?: Date;

  // Required (rule 8) before a topic can move to "resolved" — see
  // DiscussionTopicService.resolve().
  @Column({ type: "text", nullable: true })
  rootCauseSummary?: string;

  @Column({ default: false })
  promotedToKnowledgeBase: boolean;

  @Column({ nullable: true })
  promotedToKBBy?: string;

  @Column({ nullable: true })
  promotedToKBByDisplayName?: string;

  @Column({ type: "timestamp", nullable: true })
  promotedToKBAt?: Date;

  // Free-form write-up for non-question topics ("sharing"/"announcement") —
  // the structured 6-part fields below are question-specific, so a knowledge
  // share or announcement needs its own plain content field instead of being
  // forced through "problem"/"desiredOutcome" labels that wouldn't fit.
  @Column({ type: "text", nullable: true })
  body?: string;

  // ---- The mandatory 6-part structured question (real typed columns, not
  // jsonb — this shape is fixed and known, same reasoning as Quiz's typed
  // exam-metadata columns; jsonb here would also make rule 3's per-field
  // minimum-length validation much harder to enforce server-side). Only
  // required when topicType === "question" (see DTO validation). ----
  @Column({ type: "text", nullable: true })
  problem?: string;

  @Column({ type: "text", nullable: true })
  desiredOutcome?: string;

  @Column({ type: "text", nullable: true })
  alreadyTried?: string;

  @Column({ nullable: true })
  envProduct?: string;

  @Column({ nullable: true })
  envVersion?: string;

  @Column({ nullable: true })
  envOS?: string;

  @Column({ nullable: true })
  envDatabase?: string;

  @Column({ nullable: true })
  envNetwork?: string;

  @Column({ nullable: true })
  envBrowserClient?: string;

  @Column({ nullable: true })
  envDeploymentType?: string;

  @Column({ type: "text", nullable: true })
  ownHypothesis?: string;

  // Rule 5 — disclosure is enforced as a real pairing (see service:
  // aiAssisted=true requires a non-trivial aiAssistedExplanation).
  @Column({ default: false })
  aiAssisted: boolean;

  @Column({ type: "text", nullable: true })
  aiAssistedExplanation?: string;

  // Pre-submit checklist (spec section 9) — 4 real booleans, all required
  // true for a "question"-type topic (enforced in the service, not just a
  // disabled frontend button).
  @Column({ default: false })
  confirmedRedacted: boolean;

  @Column({ default: false })
  confirmedSearchedDuplicates: boolean;

  @Column({ default: false })
  confirmedNoCustomerData: boolean;

  @Column({ default: false })
  confirmedAiChecked: boolean;

  // Rule 4 — set true once a secret-pattern match is found; the create/
  // update call is rejected until the caller re-submits with this true,
  // acknowledging they reviewed the warning (see SecretPatternScanner).
  @Column({ default: false })
  confirmedSensitiveReview: boolean;

  @Column({ default: 0 })
  viewCount: number;

  @Column({ default: 0 })
  replyCount: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @Column({ type: "timestamp", nullable: true })
  lastActivityAt?: Date;

  @Column({ nullable: true })
  closedBy?: string;

  @Column({ type: "timestamp", nullable: true })
  closedAt?: Date;

  @Column({ type: "text", nullable: true })
  closeReason?: string;

  @Column({ default: false })
  isRedactedRequested: boolean;

  @Column({ nullable: true })
  redactReason?: string;

  // Workflow 33 ขั้นตอน "ซ่อนหรือลบ" — mirrors DiscussionReply's own
  // isHidden/hiddenReason/hiddenBy/hiddenByDisplayName/hiddenAt exactly
  // (see DiscussionModerationService.hideTopic/restoreTopic). Previously
  // only individual replies could be hidden; a topic whose OWN title/body
  // violated the rules had no takedown mechanism short of "close", which
  // still left it fully readable to everyone.
  @Column({ default: false })
  isHidden: boolean;

  @Column({ nullable: true })
  hiddenReason?: string;

  @Column({ nullable: true })
  hiddenBy?: string;

  @Column({ nullable: true })
  hiddenByDisplayName?: string;

  @Column({ type: "timestamp", nullable: true })
  hiddenAt?: Date;
}
