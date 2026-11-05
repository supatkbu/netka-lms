import { Body, Controller, Get, Injectable, Module, Param, Put, Req } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsArray, IsInt, IsNotEmpty, IsString, Max, Min, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { Roles } from "../auth/roles.guard";
import { CourseSkillWeight } from "./course-skill-weight.entity";
import { assertSkillSemantic, isKpiSemanticSkill } from "../competency/skill-semantics";
import { ProductSkillTemplate } from "./product-skill-template.entity";
import { CourseSkillCatalogService } from "./course-skill-catalog.service";
import { CourseMeta } from "../courses/course-meta.entity";
import { Quiz } from "../quiz/quiz.entity";
import { Product } from "../library/product.entity";

class WeightEntryDto {
  @IsString() @IsNotEmpty() skillName: string;
  @IsInt() @Min(0) @Max(100) weight: number;
}

class SetWeightsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WeightEntryDto)
  weights: WeightEntryDto[];
}

@Injectable()
export class SkillMappingService {
  constructor(@InjectRepository(CourseSkillWeight) private repo: Repository<CourseSkillWeight>) {}

  async getWeightsForCourse(courseId: string): Promise<CourseSkillWeight[]> {
    const rows = await this.repo.find({ where: { courseId } });
    return rows.filter((row) => !isKpiSemanticSkill(row.skillName));
  }

  // Replaces every weight row for this course with the new set in one shot
  // (delete-then-insert, same "whole set at once" convention as
  // QuizService.upsertForCourse's questions array) — the admin UI always
  // submits the full per-course weight table, not incremental patches.
  async setWeightsForCourse(courseId: string, weights: { skillName: string; weight: number }[]): Promise<CourseSkillWeight[]> {
    for (const { skillName } of weights) {
      assertSkillSemantic(skillName);
    }
    await this.repo.delete({ courseId });
    if (weights.length === 0) return [];
    const rows = weights.map((w) => this.repo.create({ courseId, skillName: w.skillName, weight: w.weight }));
    return this.repo.save(rows);
  }

  // Sum of weight across every course weighted for this skill — shown in the
  // admin UI as "รวม X/100" so an admin can see at a glance whether a skill's
  // course weights add up (not a hard DB constraint, same reasoning as
  // PracticalAssessment.rubric's maxPoints total).
  async getTotalWeightForSkill(skillName: string): Promise<number> {
    assertSkillSemantic(skillName);
    const rows = await this.repo.find({ where: { skillName } });
    return rows.reduce((sum, r) => sum + r.weight, 0);
  }

  // All configured weights grouped by skillName — SkillGapService.
  // recomputeForUser's course component reads this once per recompute
  // (same shape as its existing coursesBySkill()).
  async allBySkill(): Promise<Map<string, CourseSkillWeight[]>> {
    const rows = await this.repo.find();
    const map = new Map<string, CourseSkillWeight[]>();
    for (const r of rows) {
      if (isKpiSemanticSkill(r.skillName)) continue;
      if (!map.has(r.skillName)) map.set(r.skillName, []);
      map.get(r.skillName)!.push(r);
    }
    return map;
  }
}

// GET /skill-mapping/courses/:courseId/skills — weights currently set for a course
// PUT /skill-mapping/courses/:courseId/skills — admin replaces the whole set
@Controller("skill-mapping/courses")
@Roles("admin")
export class SkillMappingController {
  constructor(private readonly service: SkillMappingService) {}

  @Get(":courseId/skills")
  getForCourse(@Param("courseId") courseId: string) {
    return this.service.getWeightsForCourse(courseId);
  }

  @Put(":courseId/skills")
  setForCourse(@Param("courseId") courseId: string, @Body() dto: SetWeightsDto) {
    return this.service.setWeightsForCourse(courseId, dto.weights);
  }
}

// GET /skill-mapping/skills/:skillName/total — sum of weight across every
// course weighted for this skill, shown in the admin UI as "รวม X/100".
@Controller("skill-mapping/skills")
@Roles("admin")
export class SkillMappingSkillsController {
  constructor(private readonly service: SkillMappingService) {}

  @Get(":skillName/total")
  async getTotal(@Param("skillName") skillName: string) {
    return { skillName, total: await this.service.getTotalWeightForSkill(skillName) };
  }
}

// GET /skill-mapping/overview — ทุกคอร์ส (ทุกสถานะ) + สถานะการผูกทักษะ + ชุดทักษะประจำผลิตภัณฑ์
// PUT /skill-mapping/products/:product/template — แทนที่ชุดทักษะของผลิตภัณฑ์ทั้งชุด
@Controller("skill-mapping")
@Roles("admin")
export class SkillCatalogController {
  constructor(private readonly catalog: CourseSkillCatalogService) {}

  @Get("overview")
  overview() {
    return this.catalog.overview();
  }

  @Put("products/:product/template")
  setTemplate(@Param("product") product: string, @Body() dto: SetWeightsDto, @Req() req: any) {
    return this.catalog.setProductTemplate(product, dto.weights, req.user?.sub);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([CourseSkillWeight, ProductSkillTemplate, CourseMeta, Quiz, Product])],
  controllers: [SkillMappingController, SkillMappingSkillsController, SkillCatalogController],
  providers: [SkillMappingService, CourseSkillCatalogService],
  exports: [SkillMappingService],
})
export class SkillMappingModule {}
