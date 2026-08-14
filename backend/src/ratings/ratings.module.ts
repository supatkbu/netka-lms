import { BadRequestException, Body, Controller, Get, Injectable, Module, Param, Post, Query, Req } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from "class-validator";
import { Public } from "../auth/public.decorator";
import { CourseRating } from "./course-rating.entity";
import { Enrollment } from "../enrollments/enrollment.entity";

class RateCourseDto {
  @IsString() @IsNotEmpty() courseId: string;
  @IsInt() @Min(1) @Max(5) rating: number;
  @IsOptional() @IsString() comment?: string;
}

@Injectable()
export class RatingsService {
  constructor(
    @InjectRepository(CourseRating) private repo: Repository<CourseRating>,
    @InjectRepository(Enrollment) private enrollmentRepo: Repository<Enrollment>
  ) {}

  // ให้คะแนนได้เฉพาะหลักสูตรที่เรียนจบแล้วจริง (status "passed") — ไม่ใช่แค่
  // ลงทะเบียนไว้เฉยๆ กันกรณีให้คะแนนหลักสูตรที่ยังไม่ได้เรียน
  private async assertCompleted(userId: string, courseId: string): Promise<void> {
    const enrollment = await this.enrollmentRepo.findOneBy({ userId, courseId, status: "passed" });
    if (!enrollment) {
      throw new BadRequestException("ให้คะแนนได้เฉพาะหลักสูตรที่เรียนจบแล้วเท่านั้น");
    }
  }

  async upsert(userId: string, dto: RateCourseDto): Promise<CourseRating> {
    await this.assertCompleted(userId, dto.courseId);
    const existing = await this.repo.findOneBy({ userId, courseId: dto.courseId });
    if (existing) {
      existing.rating = dto.rating;
      existing.comment = dto.comment;
      return this.repo.save(existing);
    }
    return this.repo.save(this.repo.create({ userId, courseId: dto.courseId, rating: dto.rating, comment: dto.comment }));
  }

  getForUser(userId: string, courseId: string): Promise<CourseRating | null> {
    return this.repo.findOneBy({ userId, courseId });
  }

  async getSummary(courseId: string): Promise<{ courseId: string; average: number; count: number }> {
    const { avg, count } = await this.repo
      .createQueryBuilder("r")
      .select("AVG(r.rating)", "avg")
      .addSelect("COUNT(*)", "count")
      .where("r.courseId = :courseId", { courseId })
      .getRawOne<{ avg: string | null; count: string }>();
    return { courseId, average: avg ? Math.round(Number(avg) * 10) / 10 : 0, count: Number(count) };
  }
}

// POST /ratings                      — ให้คะแนน/แก้คะแนนหลักสูตร (ต้องเรียนจบแล้ว)
// GET  /ratings/mine?courseId=       — คะแนนที่ผู้ใช้ปัจจุบันเคยให้ไว้
// GET  /courses/:courseId/ratings/summary — ค่าเฉลี่ย+จำนวนคน (public, ใช้ใน catalog)
@Controller()
export class RatingsController {
  constructor(private readonly service: RatingsService) {}

  @Post("ratings")
  rate(@Body() dto: RateCourseDto, @Req() req: any) {
    return this.service.upsert(req.user.sub, dto);
  }

  @Get("ratings/mine")
  mine(@Query("courseId") courseId: string, @Req() req: any) {
    return this.service.getForUser(req.user.sub, courseId);
  }

  @Public()
  @Get("courses/:courseId/ratings/summary")
  summary(@Param("courseId") courseId: string) {
    return this.service.getSummary(courseId);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([CourseRating, Enrollment])],
  controllers: [RatingsController],
  providers: [RatingsService],
})
export class RatingsModule {}
