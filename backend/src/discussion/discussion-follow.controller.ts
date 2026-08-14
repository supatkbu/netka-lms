import { Controller, Delete, Get, Param, Post, Req } from "@nestjs/common";
import { DiscussionFollowService } from "./discussion-follow.service";

@Controller("discussion")
export class DiscussionFollowController {
  constructor(private readonly service: DiscussionFollowService) {}

  @Get("me/followed-topics")
  followedTopics(@Req() req: any) {
    return this.service.listFollowedTopicIds(req.user?.sub);
  }

  @Post("topics/:id/follow")
  follow(@Param("id") id: string, @Req() req: any) {
    return this.service.followTopic(req.user?.sub, id);
  }

  @Delete("topics/:id/follow")
  unfollow(@Param("id") id: string, @Req() req: any) {
    return this.service.unfollowTopic(req.user?.sub, id);
  }

  @Post("products/:tag/follow")
  followProduct(@Param("tag") tag: string, @Req() req: any) {
    return this.service.followProduct(req.user?.sub, tag);
  }

  @Delete("products/:tag/follow")
  unfollowProduct(@Param("tag") tag: string, @Req() req: any) {
    return this.service.unfollowProduct(req.user?.sub, tag);
  }

  @Get("me/saved-replies")
  savedReplies(@Req() req: any) {
    return this.service.listSavedReplyIds(req.user?.sub);
  }

  @Post("replies/:id/save")
  saveReply(@Param("id") id: string, @Req() req: any) {
    return this.service.saveReply(req.user?.sub, id);
  }

  @Delete("replies/:id/save")
  unsaveReply(@Param("id") id: string, @Req() req: any) {
    return this.service.unsaveReply(req.user?.sub, id);
  }
}
