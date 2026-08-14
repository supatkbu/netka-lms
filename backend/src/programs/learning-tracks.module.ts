import { BadRequestException, Body, Controller, Get, Injectable, Module, Post, Req } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { Roles } from "../auth/roles.guard";
import { LearningTrack } from "./learning-track.entity";
import { CourseMeta } from "../courses/course-meta.entity";

const LEVELS = ["101", "201", "301", "401", "501"] as const;

class CreateLearningTrackDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  objectives?: string;

  @IsOptional()
  @IsString()
  programId?: string;

  // Workflow 9 ("Program, Level และ Track") — Level ที่ track นี้สังกัด (ถ้ามี)
  @IsOptional()
  @IsIn(LEVELS)
  level?: (typeof LEVELS)[number];
}

@Injectable()
export class LearningTracksService {
  constructor(
    @InjectRepository(LearningTrack) private repo: Repository<LearningTrack>,
    @InjectRepository(CourseMeta) private courseMetaRepo: Repository<CourseMeta>
  ) {}

  async list(): Promise<(LearningTrack & { courseCount: number })[]> {
    const tracks = await this.repo.find({ order: { name: "ASC" } });
    const counts = await this.courseMetaRepo
      .createQueryBuilder("c")
      .select("c.learningTrack", "track")
      .addSelect("COUNT(*)", "count")
      .where("c.learningTrack IS NOT NULL")
      .groupBy("c.learningTrack")
      .getRawMany<{ track: string; count: string }>();
    const countByName = new Map(counts.map((c) => [c.track, Number(c.count)]));
    return tracks.map((t) => ({ ...t, courseCount: countByName.get(t.name) ?? 0 }));
  }

  async create(dto: CreateLearningTrackDto, createdBy: string): Promise<LearningTrack> {
    const existing = await this.repo.findOneBy({ name: dto.name });
    if (existing) throw new BadRequestException(`Learning Track "${dto.name}" มีอยู่แล้ว`);
    return this.repo.save(this.repo.create({ ...dto, createdBy }));
  }
}

// GET  /learning-tracks — รายการ Track พร้อมจำนวนรายวิชาในสังกัด
// POST /learning-tracks — สร้าง Track ใหม่ (admin)
@Controller("learning-tracks")
export class LearningTracksController {
  constructor(private readonly service: LearningTracksService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Post()
  @Roles("admin")
  create(@Body() dto: CreateLearningTrackDto, @Req() req: any) {
    return this.service.create(dto, req.user.sub);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([LearningTrack, CourseMeta])],
  controllers: [LearningTracksController],
  providers: [LearningTracksService],
})
export class LearningTracksModule {}
