import { BadRequestException } from "@nestjs/common";
import { SkillMappingService } from "./skill-mapping.module";

describe("SkillMappingService KPI semantic gate", () => {
  it.each(["KPI", "Key Performance Indicator", "\u0e15\u0e31\u0e27\u0e0a\u0e35\u0e49\u0e27\u0e31\u0e14\u0e1c\u0e25\u0e07\u0e32\u0e19"])("rejects mapping writes before deleting existing rows: %s", async (skillName) => {
    const repo = { delete: jest.fn(), create: jest.fn(), save: jest.fn() } as any;
    const service = new SkillMappingService(repo);

    await expect(service.setWeightsForCourse("course-1", [{ skillName, weight: 100 }])).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.delete).not.toHaveBeenCalled();
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("quarantines legacy KPI mappings on reads", async () => {
    const repo = {
      find: jest.fn().mockResolvedValue([
        { courseId: "course-1", skillName: "KPI", weight: 50 },
        { courseId: "course-1", skillName: "Linux", weight: 50 },
      ]),
    } as any;
    const service = new SkillMappingService(repo);

    await expect(service.getWeightsForCourse("course-1")).resolves.toEqual([
      expect.objectContaining({ skillName: "Linux" }),
    ]);
  });
});
