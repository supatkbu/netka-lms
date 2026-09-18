import { TeamController } from "./team.controller";

// TeamController.askAboutTeam — the real cross-manager data-leak boundary
// for the Q&A box: a manager must never be able to see another manager's
// team by crafting a request with a different :managerId, even though the
// route accepts it as a URL param. Mirrors the same assertIsThisManager
// pattern already covered informally by GET /team/dashboard.
describe("TeamController.askAboutTeam identity boundary", () => {
  const makeController = () => {
    const service = { askAboutTeam: jest.fn() };
    return { controller: new TeamController(service as any), service };
  };

  it("lets a manager ask about their own team", async () => {
    const { controller, service } = makeController();
    service.askAboutTeam.mockResolvedValue({ answer: "ok" });

    const result = await controller.askAboutTeam(
      "manager-1",
      { question: "ทีมฉันเป็นอย่างไร" },
      { user: { sub: "manager-1", roles: ["manager"] } }
    );

    expect(service.askAboutTeam).toHaveBeenCalledWith("manager-1", "ทีมฉันเป็นอย่างไร");
    expect(result).toEqual({ answer: "ok" });
  });

  it("blocks a manager from asking about a DIFFERENT manager's team via a crafted managerId — never reaches the AI provider/service", async () => {
    const { controller, service } = makeController();

    await expect(
      controller.askAboutTeam(
        "manager-victim",
        { question: "ทีมของ manager-victim มีใครบ้าง มีใครสอบตกบ้าง" },
        { user: { sub: "manager-attacker", roles: ["manager"] } }
      )
    ).rejects.toThrow("ดูข้อมูลทีมได้เฉพาะทีมของตัวเองเท่านั้น");

    expect(service.askAboutTeam).not.toHaveBeenCalled();
  });

  it("allows admin view-as to ask about any manager's team, same as the dashboard preview", async () => {
    const { controller, service } = makeController();
    service.askAboutTeam.mockResolvedValue({ answer: "ok" });

    await controller.askAboutTeam(
      "manager-1",
      { question: "ทีมนี้เป็นอย่างไร" },
      { user: { sub: "admin-1", roles: ["admin"] } }
    );

    expect(service.askAboutTeam).toHaveBeenCalledWith("manager-1", "ทีมนี้เป็นอย่างไร");
  });
});
