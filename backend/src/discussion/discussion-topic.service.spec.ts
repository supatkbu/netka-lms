import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { DiscussionTopicService } from "./discussion-topic.service";

describe("DiscussionTopicService integrity and permissions", () => {
  const topic = {
    topicId: "topic-1", authorId: "author-1", status: "answered", isHidden: false,
    categoryId: "cat-1", visibility: "public_company", replyCount: 1, viewCount: 0,
  } as any;
  let repo: any;
  let categoryRepo: any;
  let replyRepo: any;
  let permissions: any;
  let service: DiscussionTopicService;

  beforeEach(() => {
    const topicRepository = { update: jest.fn(), findOneByOrFail: jest.fn().mockResolvedValue({ ...topic, status: "closed" }) };
    const logRepository = { create: jest.fn((value) => value), save: jest.fn() };
    repo = {
      findOneBy: jest.fn().mockResolvedValue(topic),
      findOneByOrFail: jest.fn().mockResolvedValue(topic),
      update: jest.fn(),
      create: jest.fn((value) => value),
      save: jest.fn((value) => ({ topicId: "created", ...value })),
      manager: {
        transaction: jest.fn(async (callback) => callback({
          getRepository: jest.fn((entity) => entity.name === "DiscussionTopic" ? topicRepository : logRepository),
        })),
      },
    };
    categoryRepo = { findOneBy: jest.fn().mockResolvedValue({ categoryId: "cat-1", key: "announcement" }) };
    replyRepo = { findOneBy: jest.fn() };
    permissions = { hasPermission: jest.fn().mockResolvedValue(false) };
    service = new DiscussionTopicService(
      repo, {} as any, categoryRepo, replyRepo,
      { getMembership: jest.fn().mockResolvedValue(null) } as any,
      { getUserDepartment: jest.fn().mockResolvedValue(null) } as any,
      {} as any, {} as any, permissions,
      { syncTopics: jest.fn() } as any,
    );
  });

  it("rejects Announcement creation by a normal user at the server", async () => {
    await expect(service.create({
      title: "ประกาศทดสอบ", categoryId: "cat-1", topicType: "announcement",
      body: "รายละเอียดประกาศที่ยาวเพียงพอสำหรับการตรวจสอบ",
    }, "employee-1", "Employee", false, ["employee"])).rejects.toBeInstanceOf(ForbiddenException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("rejects RESOLVED without an accepted answer", async () => {
    await expect(service.resolve("topic-1", "สรุปสาเหตุที่มีความยาวเพียงพอ", "" as any, "author-1", ["employee"]))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("rejects an accepted answer from another topic", async () => {
    replyRepo.findOneBy.mockResolvedValue({ replyId: "reply-2", topicId: "other-topic", isHidden: false });
    await expect(service.resolve("topic-1", "สรุปสาเหตุที่มีความยาวเพียงพอ", "reply-2", "author-1", ["employee"]))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("blocks direct status changes to resolved and closed", async () => {
    await expect(service.setStatus("topic-1", "resolved", "admin-1", ["admin"])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.setStatus("topic-1", "closed", "admin-1", ["admin"])).rejects.toBeInstanceOf(BadRequestException);
  });

  it("requires a non-empty close reason before writing status or audit", async () => {
    await expect(service.close("topic-1", "   ", "admin-1", ["admin"])).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.manager.transaction).not.toHaveBeenCalled();
  });
});
