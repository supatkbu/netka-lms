import { Body, Controller, Get, Param, Patch, Post, Req } from "@nestjs/common";
import { IsDateString, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { CourseRevisionService } from "./course-revision.service";
import { Roles } from "../auth/roles.guard";

class CreateRevisionDto {
  @IsString() @IsNotEmpty() courseId: string;
}

class UpdateChangeSummaryDto {
  @IsString() @IsNotEmpty() changeSummary: string;
}

class SubmitReviewDto {
  @IsString() @IsNotEmpty() reviewerId: string;
  @IsOptional() @IsString() reviewerDisplayName?: string;
}

class PublishRevisionDto {
  @IsDateString() effectiveDate: string;
}

// POST  /course-revisions                        — Workflow 32 ขั้นตอน 1-2 "เลือก Course ที่ Publish" -> "สร้าง Draft Version ใหม่"
// GET   /course-revisions/course/:courseId       — ประวัติ Revision ทั้งหมดของวิชานี้
// PATCH /course-revisions/:id/change-summary     — ขั้นตอน 4 "เขียน Change Summary"
// POST  /course-revisions/:id/submit-review      — ขั้นตอน 5 "ส่ง Review" (reuse ContentReview)
// POST  /course-revisions/:id/publish            — ขั้นตอน 7-10 "กำหนด Effective Date" -> "Publish" -> "แจ้งผู้เรียน" (reuse CoursesService.publish)
@Controller("course-revisions")
@Roles("admin")
export class CourseRevisionController {
  constructor(private readonly service: CourseRevisionService) {}

  @Post()
  create(@Body() dto: CreateRevisionDto, @Req() req: any) {
    return this.service.createRevision(dto.courseId, req.user?.sub, req.user?.name);
  }

  @Get("course/:courseId")
  listForCourse(@Param("courseId") courseId: string) {
    return this.service.listForCourse(courseId);
  }

  @Patch(":id/change-summary")
  updateChangeSummary(@Param("id") id: string, @Body() dto: UpdateChangeSummaryDto) {
    return this.service.updateChangeSummary(id, dto.changeSummary);
  }

  @Post(":id/submit-review")
  submitForReview(@Param("id") id: string, @Body() dto: SubmitReviewDto, @Req() req: any) {
    return this.service.submitForReview(id, dto.reviewerId, dto.reviewerDisplayName, req.user?.sub, req.user?.name);
  }

  @Post(":id/publish")
  publish(@Param("id") id: string, @Body() dto: PublishRevisionDto, @Req() req: any) {
    return this.service.publishRevision(id, dto.effectiveDate, req.user?.sub, req.user?.name);
  }
}
