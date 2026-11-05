import { BadRequestException } from "@nestjs/common";
import { AnnouncementsService } from "./announcements.module";

function build(team: { userId: string }[]) {
  const repo = { create: jest.fn((x) => x), save: jest.fn(async (x) => ({ announcementId: "a1", ...x })) };
  const teamService = { listTeam: jest.fn().mockResolvedValue(team) };
  const notifications = { notifyAnnouncement: jest.fn().mockResolvedValue(undefined) };
  const svc = new AnnouncementsService(repo as any, teamService as any, notifications as any);
  return { svc, repo, notifications };
}

describe("AnnouncementsService.create", () => {
  it("refuses to send to an empty team instead of recording an announcement that reached 0 people", async () => {
    const { svc, repo, notifications } = build([]);
    await expect(svc.create("mgr-1", { title: "t", body: "b" } as any)).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
    expect(notifications.notifyAnnouncement).not.toHaveBeenCalled();
  });

  it("notifies every team member and records the recipient count", async () => {
    const { svc, notifications } = build([{ userId: "u1" }, { userId: "u2" }]);
    const saved = await svc.create("mgr-1", { title: "t", body: "b" } as any);
    expect(saved.recipientCount).toBe(2);
    expect(notifications.notifyAnnouncement).toHaveBeenCalledTimes(2);
  });
});
