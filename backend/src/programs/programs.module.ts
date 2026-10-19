import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, Post, Req } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsNotEmpty, IsOptional, IsString, Matches } from "class-validator";
import { Roles } from "../auth/roles.guard";
import { Program } from "./program.entity";
import { CourseMeta } from "../courses/course-meta.entity";
import { CoursesModule } from "../courses/courses.module";
import { CoursesService } from "../courses/courses.module";
import { LearningTrack } from "./learning-track.entity";
import { countProgramCourses, sameProgramKey } from "./program-course-counts";

// ป้ายกำกับ Level มาตรฐาน 5-tier เดียวกับที่ใช้ทั่วระบบ (ดู admin/new-course
// wizard's LEVELS) — Workflow 9 เรียก "Level 1 Foundation / Level 3 Advanced /
// Level 4 Certification" ซึ่งตรงกับ tier มาตรฐานเดิมอยู่แล้ว ไม่สร้าง Level
// เป็น entity แยกซ้ำซ้อน แค่ใช้ label เดียวกันตอนประกอบแผนที่หลักสูตร
const LEVEL_LABELS: Record<string, string> = {
  "101": "Level 1 — Foundation",
  "201": "Level 2 — Role-Based Track",
  "301": "Level 3 — Advanced",
  "401": "Level 4 — Certification",
  "501": "Level 5 — Expert",
};

class CreateProgramDto {
  // ตรงกับรูปแบบ tag เดิม (ตัวพิมพ์ใหญ่/ตัวเลข ไม่มีเว้นวรรค เช่น "NDPP",
  // "NLG", "NSDX") เพราะ courseId ผูกกับ tag นี้โดยตรงที่ course_meta.tag
  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Za-z0-9_-]+$/, { message: "programId ต้องเป็นตัวอักษร/ตัวเลข/ขีด ไม่มีเว้นวรรค เช่น NDPP" })
  programId: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  objectives?: string;
}

@Injectable()
export class ProgramsService {
  constructor(
    @InjectRepository(Program) private repo: Repository<Program>,
    @InjectRepository(CourseMeta) private courseMetaRepo: Repository<CourseMeta>,
    @InjectRepository(LearningTrack) private learningTrackRepo: Repository<LearningTrack>,
    private courses: CoursesService
  ) {}

  async list(): Promise<(Program & { courseCount: number; publishedCourseCount: number })[]> {
    const programs = await this.repo.find({ order: { name: "ASC" } });
    const metas = await this.courseMetaRepo.find({ select: { tag: true, status: true } });
    const counts = countProgramCourses(programs.map((p) => p.programId), metas);
    return programs.map((p) => ({
      ...p,
      courseCount: counts.get(p.programId)?.total ?? 0,
      publishedCourseCount: counts.get(p.programId)?.published ?? 0,
    }));
  }

  async create(dto: CreateProgramDto, createdBy: string): Promise<Program> {
    const existing = await this.repo.findOneBy({ programId: dto.programId });
    if (existing) throw new BadRequestException(`Program "${dto.programId}" มีอยู่แล้ว`);
    return this.repo.save(this.repo.create({ ...dto, createdBy }));
  }

  /**
   * "แผนที่หลักสูตร" (Workflow 9) — ประกอบ Program → Level → Track → รายวิชา
   * (เรียงตามลำดับ prerequisite) จากข้อมูลจริงที่มีอยู่แล้ว (course_meta.tag/
   * level/learningTrack/prerequisiteCourseId) ไม่สร้างตาราง Level/การแตกแขนง
   * Track ซ้ำซ้อน — Level ใช้ 5-tier มาตรฐานเดิม, Track ใช้ LearningTrack ที่
   * ผูกกับรายวิชาอยู่แล้ว การ "แตกแขนง" ที่ระดับเดียวกัน (เช่น Level 2 แยก
   * Privacy Track / Technical Track) ก็คือรายวิชาหลายวิชาที่ level เดียวกัน
   * แต่ learningTrack ต่างกัน — สะท้อนออกมาเป็นหลาย track bucket ในระดับนั้น
   */
  async getCurriculumMap(programId: string) {
    const program = await this.repo.findOneBy({ programId });
    if (!program) throw new NotFoundException(`ไม่พบ Program "${programId}"`);

    const all = await this.courses.listAll();
    const inProgram = all.filter((c) => sameProgramKey(c.tag, programId));
    const byId = new Map(inProgram.map((c) => [c.courseId, c]));

    // Workflow 9 ("Program, Level และ Track") ขั้นตอน "สร้าง Privacy Track" /
    // "สร้าง Technical Track" — track ที่สร้างไว้แล้วแต่ยังไม่มีรายวิชาถูก
    // มอบหมายเข้าเลย ยังต้องโผล่ในแผนที่ (courses: []) ให้ admin เห็นว่ามี
    // ช่องให้ "นำรายวิชาเข้า" ได้ ไม่ใช่แค่ track ที่เดามาจากรายวิชาที่มีอยู่แล้ว
    const registeredTracks = await this.learningTrackRepo.find({ where: { programId } });

    // ลำดับการเรียนภายในกลุ่มเดียวกัน (Level+Track) — นับความลึกของสาย
    // prerequisite (กี่ต่อกว่าจะถึงรายวิชานี้) รายวิชาที่ไม่มี prerequisite
    // ในโปรแกรมเดียวกันถือเป็นจุดเริ่ม (depth 0)
    const depthCache = new Map<string, number>();
    const depthOf = (courseId: string, seen = new Set<string>()): number => {
      if (depthCache.has(courseId)) return depthCache.get(courseId)!;
      if (seen.has(courseId)) return 0; // กันลูปข้อมูลเสีย
      const course = byId.get(courseId);
      const prereqId = course?.prerequisiteCourseId;
      const depth = prereqId && byId.has(prereqId) ? 1 + depthOf(prereqId, new Set(seen).add(courseId)) : 0;
      depthCache.set(courseId, depth);
      return depth;
    };

    const levelOrder = ["101", "201", "301", "401", "501"];
    const levels = levelOrder
      .map((level) => {
        const coursesAtLevel = inProgram.filter((c) => c.level === level);
        const tracksRegisteredAtLevel = registeredTracks.filter((t) => t.level === level);
        if (coursesAtLevel.length === 0 && tracksRegisteredAtLevel.length === 0) return null;

        const trackNames = new Set<string | null>(coursesAtLevel.map((c) => c.learningTrack || null));
        for (const t of tracksRegisteredAtLevel) trackNames.add(t.name);

        const tracks = Array.from(trackNames)
          .sort((a, b) => (a ?? "").localeCompare(b ?? ""))
          .map((track) => ({
            track,
            courses: coursesAtLevel
              .filter((c) => (c.learningTrack || null) === track)
              .sort((a, b) => depthOf(a.courseId) - depthOf(b.courseId) || a.code.localeCompare(b.code)),
          }));

        return { level, label: LEVEL_LABELS[level] ?? level, tracks };
      })
      .filter((l): l is NonNullable<typeof l> => l !== null);

    return { programId: program.programId, programName: program.name, levels };
  }
}

// GET  /programs — รายการ Program พร้อมจำนวนรายวิชาในสังกัด (นับจาก course_meta.tag)
// POST /programs — สร้าง Program ใหม่ (admin)
@Controller("programs")
export class ProgramsController {
  constructor(private readonly service: ProgramsService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Get(":programId/curriculum")
  curriculum(@Param("programId") programId: string) {
    return this.service.getCurriculumMap(programId);
  }

  @Post()
  @Roles("admin")
  create(@Body() dto: CreateProgramDto, @Req() req: any) {
    return this.service.create(dto, req.user.sub);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Program, CourseMeta, LearningTrack]), CoursesModule],
  controllers: [ProgramsController],
  providers: [ProgramsService],
})
export class ProgramsModule {}
