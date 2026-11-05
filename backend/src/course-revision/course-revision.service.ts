import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { CourseRevision } from "./course-revision.entity";
import { CoursesService } from "../courses/courses.module";
import { ContentReviewService } from "../content-review/content-review.service";
import { NotificationsService } from "../notifications/notifications.service";
// Entity-only import — just need to find enrollments for the affected-learner
// notification step, not the rest of EnrollmentsService. This module is a
// leaf (nothing imports CourseRevisionModule back), so importing
// EnrollmentsModule directly would actually be safe too, but entity-only
// keeps this consistent with the rest of the session's convention and
// avoids pulling in EnrollmentsService's much larger surface for one query.
import { Enrollment } from "../enrollments/enrollment.entity";
import { hasAdminSelfReviewEvidence, isReviewChecklistComplete } from "../content-review/content-review.policy";

// Workflow 32 ("การแก้ไขหลักสูตรที่ Publish แล้ว") — "change-management
// wrapper": ไม่ fork เนื้อหาเป็น draft/live คนละชุด (ตามที่ยืนยันกับผู้ใช้
// แล้ว) — Course/Module/Lesson ยังแก้ผ่านหน้าจัดการเนื้อหาเดิมตรงๆ ระหว่าง
// revision กำลังดำเนินอยู่ (คนละ tradeoff จาก fork เต็มรูปแบบ: ผู้เรียนอาจ
// เห็นการแก้ไขก่อน publish จริง แต่แลกกับความเสี่ยง/เวลาที่ต่ำกว่ามาก) สิ่ง
// ที่ห่อไว้จริงคือ audit trail + gate: Change Summary, ส่ง Review (reuse
// ContentReviewService), อนุมัติ, Effective Date, Publish (reuse
// CoursesService.publish), แจ้งผู้เรียนที่ได้รับผลกระทบ
@Injectable()
export class CourseRevisionService {
  constructor(
    @InjectRepository(CourseRevision) private repo: Repository<CourseRevision>,
    @InjectRepository(Enrollment) private enrollmentRepo: Repository<Enrollment>,
    private courses: CoursesService,
    private contentReviews: ContentReviewService,
    private notifications: NotificationsService
  ) {}

  listForCourse(courseId: string): Promise<CourseRevision[]> {
    return this.repo.find({ where: { courseId }, order: { createdAt: "DESC" } });
  }

  // Workflow 32 ขั้นตอน 1-2: "เลือก Course ที่ Publish" -> "สร้าง Draft
  // Version ใหม่" — จำกัดเฉพาะวิชาที่เผยแพร่แล้วจริงเท่านั้น (แก้วิชาที่ยัง
  // เป็น draft/review อยู่แล้วใช้ flow ปกติของ ContentReviewStep ได้เลย ไม่
  // ต้องผ่าน revision wrapper นี้)
  async createRevision(courseId: string, createdBy: string, createdByDisplayName?: string): Promise<CourseRevision> {
    const course = await this.courses.get(courseId);
    if (course.status !== "published") {
      throw new BadRequestException('สร้าง Revision ได้เฉพาะรายวิชาที่มีสถานะ "เผยแพร่แล้ว" เท่านั้น');
    }
    throw new BadRequestException(
      "MISSING_DEPENDENCY: published content is immutable and no isolated draft-version store exists; revision creation is blocked",
    );
  }

  // Workflow 32 ขั้นตอน 4 "เขียน Change Summary"
  async updateChangeSummary(revisionId: string, changeSummary: string): Promise<CourseRevision> {
    const revision = await this.repo.findOneBy({ revisionId });
    if (!revision) throw new NotFoundException("ไม่พบ Revision นี้");
    this.assertRevisionMutable(revision);
    if (revision.contentReviewId) {
      throw new BadRequestException("A submitted revision is immutable; create a new isolated draft revision");
    }
    revision.changeSummary = changeSummary;
    return this.repo.save(revision);
  }

  // Workflow 32 ขั้นตอน 5 "ส่ง Review" — reuse ContentReviewService ทั้งชุด
  // (Workflow 30) แทนการสร้างระบบ review คู่ขนาน
  async submitForReview(revisionId: string, reviewerId: string, reviewerDisplayName?: string, submittedBy?: string, submittedByDisplayName?: string): Promise<CourseRevision> {
    if (!submittedBy?.trim()) throw new BadRequestException("An authenticated submitter is required");
    const revision = await this.repo.findOneBy({ revisionId });
    if (!revision) throw new NotFoundException("ไม่พบ Revision นี้");
    this.assertRevisionMutable(revision);
    if (revision.contentReviewId) {
      throw new BadRequestException("A submitted revision is immutable; create a new isolated draft revision");
    }
    if (!revision.changeSummary?.trim()) {
      throw new BadRequestException("กรุณาเขียน Change Summary ก่อนส่ง Review");
    }
    if (!reviewerId?.trim()) throw new BadRequestException("MISSING_DEPENDENCY: reviewer assignment is required");
    const review = await this.contentReviews.submitForReview({
      courseId: revision.courseId,
      submittedBy,
      submittedByDisplayName,
      reviewerId,
      reviewerDisplayName,
    });
    revision.contentReviewId = review.reviewId;
    return this.repo.save(revision);
  }

  private assertRevisionMutable(revision: CourseRevision): void {
    if (revision.publicationId || revision.publishedAt) {
      throw new BadRequestException("This revision has already been published and is immutable");
    }
  }

  // Workflow 32 ขั้นตอน 7-8: "กำหนด Effective Date" -> "Publish Version
  // ใหม่" -> "เก็บ Version เดิมใน History" -> ขั้นตอน 10 "แจ้งผู้เรียนที่ได้
  // รับผลกระทบ" ในคำขอเดียว — reuse CoursesService.publish (Workflow 31)
  // ทั้งเช็คลิสต์ความครบถ้วน, การ bump Course Version, และการบันทึก
  // PublicationHistory (นั่นคือ "เก็บ Version เดิมใน History" อยู่แล้วโดย
  // ธรรมชาติ ไม่ต้องสร้างกลไกใหม่).
  async publishRevision(revisionId: string, effectiveDate: string, publishedBy?: string, publishedByDisplayName?: string): Promise<CourseRevision> {
    const revision = await this.repo.findOneBy({ revisionId });
    if (!revision) throw new NotFoundException("ไม่พบ Revision นี้");
    this.assertRevisionMutable(revision);
    if (!revision.contentReviewId) {
      throw new BadRequestException("ยังไม่ได้ส่ง Review สำหรับ Revision นี้");
    }
    const review = await this.contentReviews.getById(revision.contentReviewId);
    if (review?.status !== "passed") {
      throw new BadRequestException("Revision นี้ยังไม่ผ่านการอนุมัติ (ต้องเป็น Approved จาก Content Review ก่อน)");
    }
    if (review.courseId !== revision.courseId || !review.reviewerId || review.reviewedBy !== review.reviewerId ||
        ((review.reviewerId === revision.createdBy || review.reviewerId === review.submittedBy) && !hasAdminSelfReviewEvidence(review)) ||
        !isReviewChecklistComplete(review.checklist)) {
      throw new BadRequestException("MISSING_DEPENDENCY: revision review evidence is incomplete or conflicts with the creator");
    }
    // "กำหนด Effective Date" — วันปัจจุบัน/ย้อนหลังเท่านั้น เพราะระบบนี้ไม่มี
    // cron/scheduler ให้ auto-cutover วันในอนาคตได้จริง (ยืนยันกับผู้ใช้แล้ว)
    const todayStr = new Date().toISOString().slice(0, 10);
    if (effectiveDate > todayStr) {
      throw new BadRequestException("Effective Date ต้องเป็นวันปัจจุบันหรือย้อนหลังเท่านั้น — ระบบนี้ไม่มีตัวจับเวลาอัตโนมัติสำหรับตั้งล่วงหน้า");
    }

    const result = await this.courses.publish(revision.courseId, publishedBy, publishedByDisplayName);

    revision.effectiveDate = effectiveDate;
    revision.publishedAt = new Date();
    revision.publicationId = result.publication.publicationId;
    await this.repo.save(revision);

    // ขั้นตอน 10 "แจ้งผู้เรียนที่ได้รับผลกระทบ" — ทุกคนที่ลงทะเบียนวิชานี้
    // อยู่จริง (ไม่รวม withdrawn ซึ่งยกเลิกไปแล้วไม่เกี่ยวข้องกับเนื้อหาอีก)
    const enrollments = await this.enrollmentRepo.find({ where: { courseId: revision.courseId } });
    const affected = enrollments.filter((e) => e.status !== "withdrawn");
    const course = await this.courses.get(revision.courseId).catch(() => null);
    await Promise.all(
      affected.map((e) =>
        this.notifications
          .notifyCourseContentUpdated({
            userId: e.userId,
            courseId: revision.courseId,
            courseTitle: course?.title ?? revision.courseId,
            version: result.version,
            changeSummary: revision.changeSummary,
            revisionId: revision.revisionId,
          })
          .catch(() => undefined)
      )
    );
    revision.notifiedAt = new Date();
    revision.notifiedLearnerCount = affected.length;
    return this.repo.save(revision);
  }
}
