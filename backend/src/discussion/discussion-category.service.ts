import { BadRequestException, Injectable, OnModuleInit } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { DiscussionCategory } from "./discussion-category.entity";
import { DiscussionTopic } from "./discussion-topic.entity";
import { isEffectivelyUnanswered } from "./topic-status";

// The 9 real categories from the spec — seeded once if the table is empty,
// same pattern as CompetencyService/RoleTierService.
const SEED: { key: string; name: string; description: string; sortOrder: number }[] = [
  { key: "course_discussion", name: "Course Discussion", description: "คำถามเกี่ยวกับบทเรียน แบบทดสอบ และ Lab", sortOrder: 1 },
  { key: "product_knowledge", name: "Product Knowledge", description: "NDPP, NLG, NSDX, SMS, Enxus, EnTelligence", sortOrder: 2 },
  { key: "technical_support", name: "Technical Support", description: "Installation, Configuration, Network, Database", sortOrder: 3 },
  { key: "case_study", name: "Case Study", description: "ปัญหาจริงจากลูกค้าหรือโครงการ", sortOrder: 4 },
  { key: "troubleshooting", name: "Troubleshooting", description: "การวิเคราะห์ Error, Log และ Performance สำหรับแลกเปลี่ยนความรู้", sortOrder: 5 },
  { key: "best_practice", name: "Best Practice", description: "แนวทางติดตั้งและแก้ปัญหาที่ได้รับการยืนยัน", sortOrder: 6 },
  { key: "project_experience", name: "Project Experience", description: "บทเรียนจากการทำโครงการ", sortOrder: 7 },
  { key: "general_knowledge", name: "Knowledge Management", description: "องค์ความรู้ที่รวบรวม ตรวจสอบ และพร้อมนำกลับมาใช้", sortOrder: 8 },
  { key: "announcement", name: "Announcement", description: "ข่าวจากผู้ดูแลระบบหรือผู้สอน", sortOrder: 9 },
];

export interface DiscussionCategorySummary {
  categoryId: string;
  key: string;
  name: string;
  description?: string;
  topicCount: number;
  replyCount: number;
  unansweredCount: number;
  latestTopicTitle?: string;
  latestTopicAt?: Date;
}

@Injectable()
export class DiscussionCategoryService implements OnModuleInit {
  constructor(
    @InjectRepository(DiscussionCategory) private repo: Repository<DiscussionCategory>,
    @InjectRepository(DiscussionTopic) private topicRepo: Repository<DiscussionTopic>
  ) {}

  async onModuleInit() {
    const count = await this.repo.count();
    if (count === 0) {
      await this.repo.save(SEED.map((s) => this.repo.create(s)));
      return;
    }
    for (const canonical of SEED.filter((item) => ["troubleshooting", "general_knowledge"].includes(item.key))) {
      const current = await this.repo.findOneBy({ key: canonical.key });
      if (current && (current.name !== canonical.name || current.description !== canonical.description)) {
        await this.repo.update(current.categoryId, { name: canonical.name, description: canonical.description });
      }
    }
  }

  async listWithSummary(): Promise<DiscussionCategorySummary[]> {
    const [categories, topics] = await Promise.all([
      this.repo.find({ where: { isActive: true }, order: { sortOrder: "ASC" } }),
      this.topicRepo.find(),
    ]);
    return categories.map((c) => {
      const inCategory = topics.filter((t) => t.categoryId === c.categoryId);
      const latest = [...inCategory].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      return {
        categoryId: c.categoryId,
        key: c.key,
        name: c.name,
        description: c.description,
        topicCount: inCategory.length,
        replyCount: inCategory.reduce((sum, t) => sum + t.replyCount, 0),
        unansweredCount: inCategory.filter(isEffectivelyUnanswered).length,
        latestTopicTitle: latest?.title,
        latestTopicAt: latest?.createdAt,
      };
    });
  }

  list(): Promise<DiscussionCategory[]> {
    return this.repo.find({ where: { isActive: true }, order: { sortOrder: "ASC" } });
  }

  // key already has a DB-level unique constraint, but name did not — an
  // admin re-typing an existing category's display name under a new key
  // (e.g. "case_study_v2") previously produced a visible duplicate in the
  // feed's category grid with no error.
  async create(key: string, name: string, description?: string): Promise<DiscussionCategory> {
    const existing = await this.repo.findOneBy({ name });
    if (existing) {
      throw new BadRequestException(`มีหมวดหมู่ชื่อ "${name}" อยู่แล้ว`);
    }
    return this.repo.save(this.repo.create({ key, name, description, sortOrder: 999 }));
  }

  // Admin-only cleanup for a mistakenly-created category (e.g. a duplicate
  // from re-typing an existing name/key). Deliberately refuses to delete a
  // category that already has real topics in it — deleting those out from
  // under their authors was never asked for, so this only ever removes a
  // genuinely empty, unused row.
  async remove(categoryId: string): Promise<void> {
    const topicCount = await this.topicRepo.count({ where: { categoryId } });
    if (topicCount > 0) {
      throw new BadRequestException(`ลบไม่ได้ — หมวดหมู่นี้มีกระทู้อยู่แล้ว ${topicCount} กระทู้`);
    }
    await this.repo.delete(categoryId);
  }
}
