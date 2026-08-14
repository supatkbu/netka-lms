import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { DiscussionFollow } from "./discussion-follow.entity";
import { DiscussionSavedReply } from "./discussion-saved-reply.entity";

@Injectable()
export class DiscussionFollowService {
  constructor(
    @InjectRepository(DiscussionFollow) private followRepo: Repository<DiscussionFollow>,
    @InjectRepository(DiscussionSavedReply) private savedRepo: Repository<DiscussionSavedReply>
  ) {}

  async followTopic(userId: string, topicId: string): Promise<void> {
    const existing = await this.followRepo.findOneBy({ userId, topicId, followType: "topic" });
    if (existing) return;
    await this.followRepo.save(this.followRepo.create({ userId, topicId, followType: "topic" }));
  }

  async unfollowTopic(userId: string, topicId: string): Promise<void> {
    await this.followRepo.delete({ userId, topicId, followType: "topic" });
  }

  async followProduct(userId: string, productTag: string): Promise<void> {
    const existing = await this.followRepo.findOneBy({ userId, productTag, followType: "product" });
    if (existing) return;
    await this.followRepo.save(this.followRepo.create({ userId, productTag, followType: "product" }));
  }

  async unfollowProduct(userId: string, productTag: string): Promise<void> {
    await this.followRepo.delete({ userId, productTag, followType: "product" });
  }

  listFollowedTopicIds(userId: string): Promise<DiscussionFollow[]> {
    return this.followRepo.find({ where: { userId, followType: "topic" } });
  }

  followersOfProduct(productTag: string): Promise<DiscussionFollow[]> {
    return this.followRepo.find({ where: { productTag, followType: "product" } });
  }

  async saveReply(userId: string, replyId: string): Promise<void> {
    const existing = await this.savedRepo.findOneBy({ userId, replyId });
    if (existing) return;
    await this.savedRepo.save(this.savedRepo.create({ userId, replyId }));
  }

  async unsaveReply(userId: string, replyId: string): Promise<void> {
    await this.savedRepo.delete({ userId, replyId });
  }

  listSavedReplyIds(userId: string): Promise<DiscussionSavedReply[]> {
    return this.savedRepo.find({ where: { userId } });
  }
}
