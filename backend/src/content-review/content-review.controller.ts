import { Body, Controller, Get, Param, Patch, Post, Req } from "@nestjs/common";
import { IsIn, IsNotEmpty, IsObject, IsOptional, IsString } from "class-validator";
import { ContentReviewService } from "./content-review.service";
import { ContentReviewStatus } from "./content-review.entity";
import { Roles } from "../auth/roles.guard";

const RESULT_STATUSES: ContentReviewStatus[] = ["passed", "needs_minor_fix", "needs_fix", "rejected"];

class SubmitForReviewDto {
  @IsString() @IsNotEmpty() courseId: string;
  @IsOptional() @IsString() submittedByDisplayName?: string;
  @IsString() @IsNotEmpty() reviewerId: string;
  @IsOptional() @IsString() reviewerDisplayName?: string;
}

class UpdateChecklistDto {
  @IsObject() checklist: Record<string, boolean>;
}

class SubmitResultDto {
  @IsIn(RESULT_STATUSES) status: ContentReviewStatus;
  @IsOptional() @IsString() comment?: string;
}

// POST  /content-reviews                      — Course Owner "ส่ง Review" + "เลือก Reviewer"
//                                                (Workflow 30 ขั้นตอน 1-4, สร้างรอบใหม่เสมอ)
// GET   /content-reviews/course/:courseId     — ประวัติทุกรอบของวิชานี้ (ใหม่สุดก่อน)
// PATCH /content-reviews/:id/checklist        — "ตรวจเนื้อหา" บันทึก checklist ทันทีทีละข้อ
// PATCH /content-reviews/:id/result           — "ผล Review" -> sync CourseMeta.status จริง
@Controller("content-reviews")
export class ContentReviewController {
  constructor(private readonly service: ContentReviewService) {}

  @Post()
  @Roles("admin")
  submitForReview(@Body() dto: SubmitForReviewDto, @Req() req: any) {
    return this.service.submitForReview({
      courseId: dto.courseId,
      submittedBy: req.user?.sub,
      submittedByDisplayName: dto.submittedByDisplayName ?? req.user?.name,
      reviewerId: dto.reviewerId,
      reviewerDisplayName: dto.reviewerDisplayName,
    });
  }

  @Get("course/:courseId")
  @Roles("admin")
  listForCourse(@Param("courseId") courseId: string) {
    return this.service.listForCourse(courseId);
  }

  @Patch(":id/checklist")
  @Roles("admin")
  updateChecklist(@Param("id") id: string, @Body() dto: UpdateChecklistDto, @Req() req: any) {
    return this.service.updateChecklist(id, dto.checklist, req.user?.sub);
  }

  @Patch(":id/result")
  @Roles("admin")
  submitResult(@Param("id") id: string, @Body() dto: SubmitResultDto, @Req() req: any) {
    return this.service.submitResult(id, dto, req.user?.sub, req.user?.name);
  }
}
