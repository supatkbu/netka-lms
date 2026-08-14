import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

export type DiscussionAnswerType =
  | "verification_approach"
  | "solution"
  | "concept_explanation"
  | "project_experience"
  | "reference_doc"
  | "need_more_info";

// Rule 7 — every reply must label how confirmed its content is; this is a
// required column (no default that silently means "confirmed"), so
// unconfirmed info can never accidentally look authoritative.
export type DiscussionConfidenceLabel = "confirmed" | "hypothesis" | "experimental" | "needs_verification" | "version_specific";

export type DiscussionVerificationTier = "community" | "helpful" | "verified";

@Entity("discussion_replies")
export class DiscussionReply {
  @PrimaryGeneratedColumn("uuid")
  replyId: string;

  @Column()
  topicId: string;

  // One level of comment-on-reply nesting — genuinely built, not deferred.
  @Column({ nullable: true })
  parentReplyId?: string;

  @Column()
  authorId: string;

  @Column({ nullable: true })
  authorDisplayName?: string;

  @Column({ nullable: true })
  authorPosition?: string;

  @Column({ nullable: true })
  authorDepartment?: string;

  @Column({ type: "text" })
  body: string;

  @Column({
    type: "enum",
    enum: ["verification_approach", "solution", "concept_explanation", "project_experience", "reference_doc", "need_more_info"],
  })
  answerType: DiscussionAnswerType;

  @Column({ type: "enum", enum: ["confirmed", "hypothesis", "experimental", "needs_verification", "version_specific"] })
  confidenceLabel: DiscussionConfidenceLabel;

  @Column({ type: "enum", enum: ["community", "helpful", "verified"], default: "community" })
  verificationTier: DiscussionVerificationTier;

  @Column({ default: 0 })
  helpfulVotes: number;

  // Real Tier-3 verification — see DiscussionReplyService.canVerify(): only
  // ever set by a caller holding a real granted SME:<product>/
  // Instructor:<course> permission override. Deliberately NOT settable by
  // admin-by-role-alone (the one documented exception to this app's
  // universal admin-bypass convention).
  @Column({ nullable: true })
  verifiedBy?: string;

  @Column({ nullable: true })
  verifiedByDisplayName?: string;

  @Column({ nullable: true })
  verifiedByProductTag?: string;

  @Column({ type: "timestamp", nullable: true })
  verifiedAt?: Date;

  @Column({ default: false })
  aiAssisted: boolean;

  @Column({ type: "text", nullable: true })
  aiAssistedExplanation?: string;

  @Column({ type: "simple-array", nullable: true })
  mentionedUserIds?: string[];

  @Column({ default: 0 })
  reportCount: number;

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

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
