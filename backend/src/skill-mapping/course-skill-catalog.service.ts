import { Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { CourseSkillWeight } from "./course-skill-weight.entity";
import { ProductSkillTemplate } from "./product-skill-template.entity";
import { CourseMeta } from "../courses/course-meta.entity";
import { Quiz } from "../quiz/quiz.entity";
import { Product } from "../library/product.entity";
import { assertSkillSemantic, isKpiSemanticSkill } from "../competency/skill-semantics";

export type SkillCoverage = "mapped" | "quiz_only" | "none";

export interface CourseSkillOverviewRow {
  courseId: string;
  title: string;
  product: string | null;
  level?: string;
  status: string;
  mapped: { skillName: string; weight: number }[];
  quizSkills: { skillName: string; questionCount: number }[];
  coverage: SkillCoverage;
}

export interface ProductSkillOverview {
  product: string;
  name?: string;
  courseCount: number;
  template: { skillName: string; weight: number }[];
}

export interface CourseSkillOverview {
  courses: CourseSkillOverviewRow[];
  products: ProductSkillOverview[];
  totals: { courses: number; mapped: number; quizOnly: number; none: number; publishedWithoutMapping: number };
}

// แท็บ "คอร์ส → ทักษะ" (แอดมิน): ทุกคอร์สในระบบ (ทุกสถานะ) จัดกลุ่มตามผลิตภัณฑ์
// พร้อมสถานะการผูกทักษะ และชุดทักษะประจำผลิตภัณฑ์ (รวมผลิตภัณฑ์ที่ยังไม่มีคอร์ส)
@Injectable()
export class CourseSkillCatalogService {
  private readonly logger = new Logger(CourseSkillCatalogService.name);

  constructor(
    @InjectRepository(CourseSkillWeight) private weightRepo: Repository<CourseSkillWeight>,
    @InjectRepository(ProductSkillTemplate) private templateRepo: Repository<ProductSkillTemplate>,
    @InjectRepository(CourseMeta) private metaRepo: Repository<CourseMeta>,
    @InjectRepository(Quiz) private quizRepo: Repository<Quiz>,
    @InjectRepository(Product) private productRepo: Repository<Product>
  ) {}

  async overview(): Promise<CourseSkillOverview> {
    const [metas, weights, quizzes, templates, products] = await Promise.all([
      this.metaRepo.find(),
      this.weightRepo.find(),
      this.quizRepo.find({ select: { courseId: true, questions: true } }),
      this.templateRepo.find(),
      // ตาราง products อาจยังว่างในบางสภาพแวดล้อม — ไม่ให้ทั้งหน้าล่ม
      this.productRepo.find().catch((err) => {
        this.logger.warn(`products unavailable: ${err?.message ?? err}`);
        return [] as Product[];
      }),
    ]);

    const mappedBy = new Map<string, { skillName: string; weight: number }[]>();
    for (const w of weights) {
      if (w.weight <= 0 || isKpiSemanticSkill(w.skillName)) continue;
      mappedBy.set(w.courseId, [...(mappedBy.get(w.courseId) ?? []), { skillName: w.skillName, weight: w.weight }]);
    }
    const quizBy = new Map<string, Map<string, number>>();
    for (const q of quizzes) {
      const counts = quizBy.get(q.courseId) ?? new Map<string, number>();
      for (const question of q.questions ?? []) {
        const skill = question?.skill?.trim();
        if (!skill || isKpiSemanticSkill(skill)) continue;
        counts.set(skill, (counts.get(skill) ?? 0) + 1);
      }
      quizBy.set(q.courseId, counts);
    }

    const courses: CourseSkillOverviewRow[] = metas
      .map((m) => {
        const mapped = (mappedBy.get(m.courseId) ?? []).sort((a, b) => b.weight - a.weight || a.skillName.localeCompare(b.skillName));
        const quizSkills = [...(quizBy.get(m.courseId)?.entries() ?? [])]
          .map(([skillName, questionCount]) => ({ skillName, questionCount }))
          .sort((a, b) => b.questionCount - a.questionCount || a.skillName.localeCompare(b.skillName));
        const coverage: SkillCoverage = mapped.length ? "mapped" : quizSkills.length ? "quiz_only" : "none";
        return {
          courseId: m.courseId,
          title: m.titleTh || m.courseId,
          product: m.tag?.trim() || null,
          level: m.level,
          status: m.status,
          mapped,
          quizSkills,
          coverage,
        };
      })
      .sort(
        (a, b) =>
          Number(!a.product) - Number(!b.product) ||
          (a.product ?? "").localeCompare(b.product ?? "") ||
          (a.level ?? "").localeCompare(b.level ?? "") ||
          a.title.localeCompare(b.title)
      );

    const productNames = new Map(products.map((p) => [p.productId, p.name]));
    const productIds = new Set<string>([
      ...products.filter((p) => p.status !== "deprecated").map((p) => p.productId),
      ...courses.map((c) => c.product).filter((p): p is string => !!p),
      ...templates.map((t) => t.product),
    ]);
    const productOverview: ProductSkillOverview[] = [...productIds]
      .map((product) => ({
        product,
        name: productNames.get(product),
        courseCount: courses.filter((c) => c.product === product).length,
        template: templates
          .filter((t) => t.product === product && !isKpiSemanticSkill(t.skillName))
          .map((t) => ({ skillName: t.skillName, weight: t.weight }))
          .sort((a, b) => b.weight - a.weight || a.skillName.localeCompare(b.skillName)),
      }))
      .sort((a, b) => b.courseCount - a.courseCount || a.product.localeCompare(b.product));

    return {
      courses,
      products: productOverview,
      totals: {
        courses: courses.length,
        mapped: courses.filter((c) => c.coverage === "mapped").length,
        quizOnly: courses.filter((c) => c.coverage === "quiz_only").length,
        none: courses.filter((c) => c.coverage === "none").length,
        publishedWithoutMapping: courses.filter((c) => c.status === "published" && c.coverage !== "mapped").length,
      },
    };
  }

  // แทนที่ชุดทักษะของผลิตภัณฑ์ทั้งชุด (convention เดียวกับ setWeightsForCourse)
  async setProductTemplate(product: string, weights: { skillName: string; weight: number }[], updatedBy?: string) {
    const key = product.trim();
    for (const { skillName } of weights) assertSkillSemantic(skillName);
    await this.templateRepo.delete({ product: key });
    if (weights.length === 0) return [];
    return this.templateRepo.save(
      weights.map((w) => this.templateRepo.create({ product: key, skillName: w.skillName, weight: w.weight, updatedBy }))
    );
  }
}
