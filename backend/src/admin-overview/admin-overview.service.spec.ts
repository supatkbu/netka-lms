import { AdminOverviewService } from "./admin-overview.module";

const repo = (rows: any[] = [], count = 0) => ({ find: jest.fn().mockResolvedValue(rows), count: jest.fn().mockResolvedValue(count) });

describe("AdminOverviewService", () => {
  it("assembles queue, health and pipeline from the sources and changes nothing", async () => {
    const enrollments = repo([
      { userId: "emp1", type: "assigned", status: "in-progress", dueDate: "2026-10-01" },
      { userId: "emp2", type: "self", status: "in-progress", dueDate: null },
    ]);
    const requests = repo([], 3);
    const practical = repo([], 2);
    const membership = repo([{ userId: "emp1" }]);
    const programs = repo([{ programId: "pmp", name: "PMP" }, { programId: "csa", name: "CSA" }]);
    const tracks = repo([{ trackId: "t1", name: "Consultant", objectives: "NDPP101" }]);
    const pdpa = repo([], 2);
    const topics = repo([{ status: "open", replyCount: 0, createdAt: new Date("2026-10-17T00:00:00Z") }]);
    const courses = { listAll: jest.fn().mockResolvedValue([
      { code: "PMP101", tag: "PMP", status: "published" },
      { code: "NDPP100", tag: "NDPP", status: "draft" },
    ]) };
    const keycloak = {
      listAllUsers: jest.fn().mockResolvedValue([
        { id: "emp1", username: "a", firstName: "Anna", lastName: "A", enabled: true },
        { id: "emp2", username: "b", firstName: "Boon", lastName: "B", enabled: true },
        { id: "emp3", username: "c", firstName: "Anna", lastName: "A", enabled: true },
        { id: "adm", username: "root", firstName: "Admin", lastName: "Root", enabled: true },
        { id: "off", username: "gone", firstName: "Gone", lastName: "Off", enabled: false },
        { id: "smoke", username: "sso-smoke-test", firstName: "Smoke", lastName: "Run", enabled: true },
      ]),
      listUsersWithRole: jest.fn().mockImplementation(async (r: string) => (r === "admin" ? [{ id: "adm" }] : [])),
    };
    const svc = new AdminOverviewService(
      enrollments as any, requests as any, membership as any, practical as any, programs as any, tracks as any, topics as any, pdpa as any,
      courses as any, keycloak as any,
    );

    const o = await svc.getOverview(new Date("2026-10-19T12:00:00Z"));

    expect(o.queue).toEqual({
      overduePeople: 1, topicsOverSla: 1, usersWithoutCourses: 2, // emp3 and smoke (admin and the disabled account are not learners)
      draftCourses: 1, pendingEnrollmentRequests: 3, practicalToReview: 2, pendingPdpaRequests: 2,
    });
    expect(o.health.duplicateUsers.map((d) => d.userIds)).toEqual([["emp1", "emp3"]]);
    expect(o.health.unflaggedTestAccounts.map((t) => t.userId)).toEqual(["smoke"]);
    expect(o.health.programsWithoutCourses).toEqual([{ programId: "csa", name: "CSA" }]);
    expect(o.health.tracksWithMissingCodes).toEqual([{ trackId: "t1", name: "Consultant", missingCodes: ["NDPP101"] }]);
    expect(o.health.employeesWithoutManager.map((e) => e.userId).sort()).toEqual(["emp2", "emp3", "smoke"]);
    expect(o.pipeline).toMatchObject({ draft: 1, published: 1 });
    // read-only: nothing but find/count is ever called
    for (const r of [enrollments, requests, practical, membership, programs, tracks, topics, pdpa]) {
      expect(Object.keys(r).sort()).toEqual(["count", "find"]);
    }
  });
});
