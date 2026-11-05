import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { ContentReview, ContentReviewStatus } from "./content-review.entity";
import { CoursesService } from "../courses/courses.module";
import { NotificationsService } from "../notifications/notifications.service";
import { ASSIGNED_ADMIN_REVIEW_POLICY_MARKER, isReviewChecklistComplete } from "./content-review.policy";

// Workflow 30 ("Content Review") ผลตรวจไหน = Approved (พร้อม Publish) กับ
// ไหน = Revision Required (ส่งกลับผู้สร้าง) — ใช้ที่เดียวทั้ง sync
// CourseMeta.status และเลือกข้อความแจ้งเตือน
function isApproved(status: ContentReviewStatus): boolean {
  return status === "passed";
}

@Injectable()
export class ContentReviewService {
  constructor(
    @InjectRepository(ContentReview) private repo: Repository<ContentReview>,
    private courses: CoursesService,
    private notifications: NotificationsService
  ) {}

  listForCourse(courseId: string): Promise<ContentReview[]> {
    return this.repo.find({ where: { courseId }, order: { roundNumber: "DESC" } });
  }

  async getLatest(courseId: string): Promise<ContentReview | null> {
    const rows = await this.repo.find({ where: { courseId }, order: { roundNumber: "DESC" }, take: 1 });
    return rows[0] ?? null;
  }

  // Workflow 32 ("การแก้ไขหลักสูตรที่ Publish แล้ว") ใช้ตัวนี้เพื่อเช็คผล
  // Review ของรอบที่ CourseRevision ผูกไว้โดยตรง (ไม่ใช่แค่ "รอบล่าสุดของ
  // วิชานี้" ซึ่งอาจไม่ใช่รอบเดียวกันถ้ามีคนเริ่ม revision ใหม่ทับ)
  getById(reviewId: string): Promise<ContentReview | null> {
    return this.repo.findOneBy({ reviewId });
  }

  // Workflow 30 ขั้นตอน "Course Owner สร้างเนื้อหา" -> "บันทึกเป็น Draft" ->
  // "ส่ง Review" -> "เลือก Reviewer" ในคำขอเดียว — สร้างรอบใหม่เสมอ (ไม่ทับ
  // รอบเก่า, roundNumber ไล่ขึ้นทุกครั้ง) ทั้งตอนส่งครั้งแรกและตอน "ส่ง
  // Review ใหม่" หลังแก้ไขจาก Revision Required เหมือนกันทุกอย่าง
  async submitForReview(dto: {
    courseId: string;
    submittedBy: string;
    submittedByDisplayName?: string;
    reviewerId: string;
    reviewerDisplayName?: string;
  }): Promise<ContentReview> {
    const reviewerId = dto.reviewerId?.trim();
    if (!reviewerId) {
      throw new BadRequestException("MISSING_DEPENDENCY: reviewer assignment is required");
    }
    if (!dto.submittedBy?.trim()) {
      throw new BadRequestException("An authenticated submitter is required");
    }
    const course = await this.courses.get(dto.courseId);
    const latest = await this.getLatest(dto.courseId);
    if (latest?.status === "pending") {
      throw new BadRequestException("A review is already pending for this course");
    }
    const priorCount = await this.repo.count({ where: { courseId: dto.courseId } });
    const saved = await this.repo.save(
      this.repo.create({
        courseId: dto.courseId,
        roundNumber: priorCount + 1,
        submittedBy: dto.submittedBy,
        submittedByDisplayName: dto.submittedByDisplayName,
        reviewerId,
        reviewerDisplayName: dto.reviewerDisplayName,
        status: "pending",
      })
    );
    // "ส่ง Review" ทำให้วิชานี้เข้าสถานะ "รอตรวจสอบ" ทันที (CourseStatus =
    // "review") — เดียวกับที่ updateStatus ใช้ที่อื่นในระบบ
    await this.courses.updateStatus(dto.courseId, "review");
    if (reviewerId) {
      await this.notifications
        .notifyContentReviewRequested({
          reviewerId,
          courseId: dto.courseId,
          courseTitle: course?.title ?? dto.courseId,
          reviewId: saved.reviewId,
          roundNumber: saved.roundNumber,
          submittedBy: dto.submittedBy,
          submittedByDisplayName: dto.submittedByDisplayName,
        })
        .catch(() => undefined);
    }
    return saved;
  }

  // "ตรวจเนื้อหา" (ขั้นตอน 5) — บันทึกทันทีทีละข้อ เหมือน UX เดิมของ
  // ContentReviewStep (toggleItem auto-save), ก่อนที่จะกด "ผล Review" จริง
  async updateChecklist(reviewId: string, checklist: Record<string, boolean>, actorId?: string): Promise<ContentReview> {
    if (Object.keys(checklist).some((key) => key.startsWith("__"))) {
      throw new BadRequestException("Checklist policy keys are reserved for the server");
    }
    const review = await this.repo.findOneBy({ reviewId });
    if (!review) throw new NotFoundException("ไม่พบรอบการตรวจนี้");
    this.assertAssignedReviewer(review, actorId);
    if (review.status !== "pending") throw new BadRequestException("A completed review is immutable; submit a new review round");
    review.checklist = checklist;
    return this.repo.save(review);
  }

  // "ผล Review" (ขั้นตอน 6) -> "พร้อม Publish" / "ส่งกลับผู้สร้าง" — sync
  // CourseMeta.status ตามผลจริง ไม่ใช่แค่บันทึกไว้เฉยๆ เหมือน saveReview เดิม
  // ที่ reviewStatus ไม่เคยกระทบ CourseMeta.status เลย (ช่องว่างที่ workflow
  // นี้เข้ามาปิด)
  async submitResult(
    reviewId: string,
    dto: { comment?: string; status: ContentReviewStatus },
    reviewedBy?: string,
    reviewedByDisplayName?: string
  ): Promise<ContentReview> {
    if (dto.status === "pending") {
      throw new BadRequestException('ต้องเลือกผลตรวจจริง ("pending" ไม่ใช่ผลตรวจ)');
    }
    const review = await this.repo.findOneBy({ reviewId });
    if (!review) throw new NotFoundException("ไม่พบรอบการตรวจนี้");
    this.assertAssignedReviewer(review, reviewedBy);
    if (review.status !== "pending") throw new BadRequestException("A completed review is immutable; submit a new review round");
    if (dto.status === "passed" && !isReviewChecklistComplete(review.checklist)) {
      throw new BadRequestException("Review checklist must be complete before approval");
    }
    // Entry points are restricted to authenticated Admins by the controller.
    // Only new, completed approvals gain policy evidence; legacy self-reviews
    // do not become valid merely because the policy has changed.
    if (dto.status === "passed") {
      review.checklist = { ...review.checklist, [ASSIGNED_ADMIN_REVIEW_POLICY_MARKER]: true };
    }
    review.status = dto.status;
    review.comment = dto.comment;
    review.reviewedBy = reviewedBy;
    review.reviewedByDisplayName = reviewedByDisplayName;
    review.reviewedAt = new Date();
    const saved = await this.repo.save(review);

    const approved = isApproved(dto.status);
    await this.courses.applyContentReviewOutcome(review.courseId, approved);

    const course = await this.courses.get(review.courseId).catch(() => null);
    await this.notifications
      .notifyContentReviewResult({
        submittedBy: review.submittedBy,
        courseId: review.courseId,
        courseTitle: course?.title ?? review.courseId,
        reviewId: review.reviewId,
        approved,
        reviewerId: reviewedBy,
        reviewerDisplayName: reviewedByDisplayName,
        comment: dto.comment,
      })
      .catch(() => undefined);

    return saved;
  }

  private assertAssignedReviewer(review: ContentReview, actorId?: string): void {
    if (!review.reviewerId) throw new BadRequestException("MISSING_DEPENDENCY: reviewer assignment is required");
    if (!actorId || actorId !== review.reviewerId) {
      throw new BadRequestException("Only the assigned reviewer may update or complete this review");
    }
  }
}
