import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { KnowledgeCheck, KnowledgeCheckPublishStatus, KnowledgeCheckQuestion } from "./knowledge-check.entity";

export interface KnowledgeCheckSettings {
  courseId?: string;
  title?: string;
}

@Injectable()
export class KnowledgeCheckService {
  constructor(@InjectRepository(KnowledgeCheck) private repo: Repository<KnowledgeCheck>) {}

  // Learner-facing — 'draft' behaves as "no Knowledge Check exists yet for
  // this Lesson" (same contract as QuizService.getForLearner for a
  // not-yet-published Quiz), so the frontend panel simply doesn't render
  // rather than showing an error. Unlike Quiz, correctIndex/explanation are
  // returned as-is: there's no scoring/certificate at stake here, so there's
  // nothing to protect by stripping answers server-side — the whole point is
  // instant per-question feedback the moment the learner picks an answer.
  async getForLearner(lessonId: string): Promise<KnowledgeCheck | null> {
    const kc = await this.repo.findOneBy({ lessonId });
    if (!kc || kc.status !== "published") return null;
    return kc;
  }

  // Admin authoring view — returns the row regardless of publish status (a
  // draft-in-progress still needs to be editable), or null if none exists
  // yet for this Lesson (not a 404 — "not created yet" is the normal state
  // for most Lessons, same as Quiz.getForCourse's contract).
  async getForAdmin(lessonId: string): Promise<KnowledgeCheck | null> {
    return this.repo.findOneBy({ lessonId });
  }

  // Full replace of `questions`, same one-row-per-key upsert shape as
  // QuizService.upsertForCourse. A brand-new row starts 'draft' (see
  // KnowledgeCheck.status's comment); re-upserting an existing row leaves
  // its current publish status untouched — authoring edits to an already-
  // published check shouldn't silently unpublish it out from under a
  // learner mid-lesson.
  async upsertForLesson(
    lessonId: string,
    questions: KnowledgeCheckQuestion[],
    settings: KnowledgeCheckSettings = {}
  ): Promise<KnowledgeCheck> {
    const existing = await this.repo.findOneBy({ lessonId });
    const row = existing ?? this.repo.create({ lessonId, status: "draft" as KnowledgeCheckPublishStatus });
    row.questions = questions;
    if (settings.courseId !== undefined) row.courseId = settings.courseId;
    if (settings.title !== undefined) row.title = settings.title;
    return this.repo.save(row);
  }

  async setPublishStatus(lessonId: string, status: KnowledgeCheckPublishStatus): Promise<KnowledgeCheck> {
    const kc = await this.repo.findOneBy({ lessonId });
    if (!kc) throw new NotFoundException("ยังไม่มี Knowledge Check สำหรับ Lesson นี้");
    kc.status = status;
    return this.repo.save(kc);
  }

  async remove(lessonId: string): Promise<void> {
    const kc = await this.repo.findOneBy({ lessonId });
    if (!kc) throw new NotFoundException("ยังไม่มี Knowledge Check สำหรับ Lesson นี้");
    await this.repo.remove(kc);
  }
}
