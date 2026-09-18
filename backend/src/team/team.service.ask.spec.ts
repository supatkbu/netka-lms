import { TeamService } from "./team.service";
import { AiProviderFactory } from "../ai/ai-provider.factory";

// TeamService.askAboutTeam — regression coverage for the grounding
// discipline described in its header comment: the AI provider only ever
// sees a JSON snapshot built from getTeamDashboard(managerId), never
// queries anything itself, and this service method never widens scope
// beyond whatever managerId it was called with (the actual cross-manager
// leak boundary is TeamController.askAboutTeam's assertIsThisManager guard
// — see team.controller.ask.spec.ts for that test).
describe("TeamService.askAboutTeam", () => {
  const buildService = () =>
    new TeamService(
      {} as any, {} as any, {} as any, {} as any, {} as any, {} as any,
      {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any
    );

  const baseSummary = {
    teamSize: 1,
    members: [{ userId: "emp-a1", userDisplayName: "พนักงาน เอ" }],
    completionRate: 50,
    activeLearners: 1,
    overdueCount: 0,
    mandatoryCompliance: { rate: 100, notPassed: 0 },
    avgScore: 80,
    learningHours: 10,
    availableProducts: [],
    monthlyCompletion: [],
    skillCoverage: [],
    productReadiness: [],
    learningFunnel: { assigned: 1, attempted: 1, passed: 1 },
    healthSummary: { normal: 1, watch: 0, "at-risk": 0, urgent: 0 },
    groupScore: 100,
    groupScoreModel: "hybrid" as const,
    passedMemberCount: 1,
    mandatoryMemberCount: 1,
    atRiskMembers: [],
    individualProgress: [],
    alerts: [],
    pendingRequests: [],
  };

  afterEach(() => jest.restoreAllMocks());

  it("grounds the AI call strictly in THIS managerId's own dashboard data — never another manager's", async () => {
    const service = buildService();
    const dashboardSpy = jest.spyOn(service, "getTeamDashboard").mockResolvedValue(baseSummary as any);
    const chatMock = jest.fn().mockResolvedValue("ทีมของคุณมีพนักงาน เอ 1 คน เรียนจบแล้ว 50%");
    jest.spyOn(AiProviderFactory, "create").mockReturnValue({ name: "anthropic", model: "x", chat: chatMock } as any);

    const result = await service.askAboutTeam("manager-a", "ทีมฉันมีใครบ้าง");

    // getTeamDashboard is called with the exact managerId the caller passed
    // in, and dateRange "all" (not whatever the page's filter happened to
    // be) — this is the whole real scoping boundary this service relies on.
    expect(dashboardSpy).toHaveBeenCalledWith("manager-a", "all");
    expect(chatMock).toHaveBeenCalledTimes(1);

    const sentContent = chatMock.mock.calls[0][0].messages[0].content as string;
    expect(sentContent).toContain("พนักงาน เอ");
    // Never mentions a different manager's id/team — the payload is built
    // exclusively from this one summary object, nothing else is fetched.
    expect(sentContent).not.toContain("manager-b");
    expect(result.answer).toBe("ทีมของคุณมีพนักงาน เอ 1 คน เรียนจบแล้ว 50%");
  });

  it("never calls the AI provider for a blank/whitespace-only question", async () => {
    const service = buildService();
    const createSpy = jest.spyOn(AiProviderFactory, "create");
    await expect(service.askAboutTeam("manager-a", "   ")).rejects.toThrow("กรุณาพิมพ์คำถามก่อนส่ง");
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("answers plainly (does not call the AI provider) when the manager has no team yet", async () => {
    const service = buildService();
    jest.spyOn(service, "getTeamDashboard").mockResolvedValue({ ...baseSummary, teamSize: 0, members: [] } as any);
    const createSpy = jest.spyOn(AiProviderFactory, "create");

    const result = await service.askAboutTeam("manager-empty", "ทีมฉันมีใครบ้าง");

    expect(createSpy).not.toHaveBeenCalled();
    expect(result.answer).toContain("ยังไม่มีสมาชิกในทีม");
  });

  it("fails gracefully with a clear Thai message when the AI provider errors (e.g. missing API key)", async () => {
    const service = buildService();
    jest.spyOn(service, "getTeamDashboard").mockResolvedValue(baseSummary as any);
    jest.spyOn(AiProviderFactory, "create").mockReturnValue({
      name: "anthropic",
      model: "x",
      chat: jest.fn().mockRejectedValue(new Error('Missing ANTHROPIC_API_KEY for AI provider "anthropic"')),
    } as any);

    await expect(service.askAboutTeam("manager-a", "ทีมฉันเป็นอย่างไรบ้าง")).rejects.toThrow(/ANTHROPIC_API_KEY/);
  });
});
