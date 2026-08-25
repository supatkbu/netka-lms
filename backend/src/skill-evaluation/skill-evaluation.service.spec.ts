import { BadRequestException } from "@nestjs/common";
import { SkillEvaluationService } from "./skill-evaluation.service";

describe("SkillEvaluationService KPI semantic gate", () => {
  it.each(["KPI", "Key Performance Indicator", "\u0e15\u0e31\u0e27\u0e0a\u0e35\u0e49\u0e27\u0e31\u0e14\u0e1c\u0e25\u0e07\u0e32\u0e19"])("rejects direct evaluation writes: %s", async (skillName) => {
    const repo = { create: jest.fn(), save: jest.fn() } as any;
    const service = new SkillEvaluationService(repo, {} as any);

    expect(() => service.create({
      userId: "employee-1",
      evaluatorId: "manager-1",
      skillName,
      score: 80,
    })).toThrow(BadRequestException);
    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("quarantines legacy KPI evaluations on reads", async () => {
    const repo = {
      find: jest.fn().mockResolvedValue([
        { skillName: "KPI", score: 90 },
        { skillName: "Linux", score: 70 },
      ]),
    } as any;
    const service = new SkillEvaluationService(repo, {} as any);

    await expect(service.listForUser("employee-1")).resolves.toEqual([
      expect.objectContaining({ skillName: "Linux" }),
    ]);
  });
});
