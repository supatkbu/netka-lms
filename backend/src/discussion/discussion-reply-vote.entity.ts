import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

// Real distinct-user "helpful" votes — backs DiscussionReply.helpfulVotes so
// one person can't inflate a reply's count by re-voting. A 3rd distinct
// vote auto-flips verificationTier community->helpful (see
// DiscussionReplyService.voteHelpful).
@Entity("discussion_reply_votes")
@Index(["replyId", "userId"], { unique: true })
export class DiscussionReplyVote {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  replyId: string;

  @Column()
  userId: string;

  @CreateDateColumn()
  createdAt: Date;
}
