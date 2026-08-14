import { BadRequestException, Body, Controller, Delete, Get, Injectable, Module, Param, Patch, Post, Query, Req } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from "class-validator";
import { Roles } from "../auth/roles.guard";
import { QuestionBankItem, QuestionBankStatus } from "./question-bank-item.entity";

const QUESTION_TYPES = ["Multiple Choice", "True/False", "Scenario"];
const DIFFICULTIES = ["easy", "medium", "hard"];
const STATUSES = ["draft", "pending_review", "approved", "rejected"];

class CreateQuestionDto {
  @IsString() @IsNotEmpty() productId: string;
  @IsIn(QUESTION_TYPES) questionType: string;
  @IsString() @IsNotEmpty() questionText: string;
  @IsArray() @IsString({ each: true }) choices: string[];
  @IsInt() correctIndex: number;
  @IsOptional() @IsString() explanation?: string;
  @IsIn(DIFFICULTIES) difficulty: string;
  @IsOptional() @IsString() skillId?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100) weight?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
}

class UpdateQuestionDto {
  @IsOptional() @IsString() productId?: string;
  @IsOptional() @IsIn(QUESTION_TYPES) questionType?: string;
  @IsOptional() @IsString() questionText?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) choices?: string[];
  @IsOptional() @IsInt() correctIndex?: number;
  @IsOptional() @IsString() explanation?: string;
  @IsOptional() @IsIn(DIFFICULTIES) difficulty?: string;
  @IsOptional() @IsString() skillId?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100) weight?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
}

class DecideQuestionDto {
  @IsIn(["approved", "rejected"]) status: "approved" | "rejected";
  @IsOptional() @IsString() reviewerComment?: string;
}

@Injectable()
export class QuestionBankService {
  constructor(@InjectRepository(QuestionBankItem) private repo: Repository<QuestionBankItem>) {}

  // `${productId}-Q####`, numbered per-product from the count of existing
  // rows for that product. Retries once on a unique-constraint collision
  // (two admins creating the same product's next question concurrently) —
  // good enough for this low-concurrency admin tool, not worth a DB sequence.
  private async nextQuestionCode(productId: string): Promise<string> {
    const count = await this.repo.count({ where: { productId } });
    return `${productId}-Q${String(count + 1).padStart(4, "0")}`;
  }

  async create(userId: string, dto: CreateQuestionDto): Promise<QuestionBankItem> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const questionCode = await this.nextQuestionCode(dto.productId);
      try {
        const entity = this.repo.create({
          productId: dto.productId,
          questionType: dto.questionType as QuestionBankItem["questionType"],
          questionText: dto.questionText,
          choices: dto.choices,
          correctIndex: dto.correctIndex,
          explanation: dto.explanation,
          difficulty: dto.difficulty as QuestionBankItem["difficulty"],
          skillId: dto.skillId,
          weight: dto.weight,
          tags: dto.tags,
          questionCode,
          createdBy: userId,
          status: "draft",
        });
        return await this.repo.save(entity);
      } catch (err: any) {
        if (attempt === 1 || err?.code !== "23505") throw err;
      }
    }
    throw new BadRequestException("ไม่สามารถสร้าง Question Code ได้");
  }

  list(filters: { status?: string; productId?: string; skillId?: string; difficulty?: string }): Promise<QuestionBankItem[]> {
    const where: any = {};
    if (filters.status) where.status = filters.status;
    if (filters.productId) where.productId = filters.productId;
    if (filters.skillId) where.skillId = filters.skillId;
    if (filters.difficulty) where.difficulty = filters.difficulty;
    return this.repo.find({ where, order: { createdAt: "DESC" } });
  }

  async findOne(id: string): Promise<QuestionBankItem> {
    const item = await this.repo.findOneBy({ questionId: id });
    if (!item) throw new BadRequestException("ไม่พบคำถามนี้ในคลังคำถาม");
    return item;
  }

  async update(id: string, dto: UpdateQuestionDto): Promise<QuestionBankItem> {
    const item = await this.findOne(id);
    if (item.status !== "draft" && item.status !== "rejected") {
      throw new BadRequestException("แก้ไขได้เฉพาะคำถามสถานะ draft หรือ rejected เท่านั้น");
    }
    Object.assign(item, dto);
    return this.repo.save(item);
  }

  async submit(id: string): Promise<QuestionBankItem> {
    const item = await this.findOne(id);
    if (item.status !== "draft" && item.status !== "rejected") {
      throw new BadRequestException("ส่ง Review ได้เฉพาะคำถามสถานะ draft หรือ rejected เท่านั้น");
    }
    item.status = "pending_review";
    return this.repo.save(item);
  }

  async decide(id: string, reviewerId: string, dto: DecideQuestionDto): Promise<QuestionBankItem> {
    const item = await this.findOne(id);
    if (item.status !== "pending_review") {
      throw new BadRequestException("อนุมัติ/ปฏิเสธได้เฉพาะคำถามที่อยู่ระหว่างตรวจสอบเท่านั้น");
    }
    item.status = dto.status as QuestionBankStatus;
    item.reviewerComment = dto.reviewerComment;
    item.reviewedBy = reviewerId;
    item.reviewedAt = new Date();
    return this.repo.save(item);
  }

  async remove(id: string): Promise<void> {
    const item = await this.findOne(id);
    if (item.status !== "draft") {
      throw new BadRequestException("ลบได้เฉพาะคำถามสถานะ draft เท่านั้น");
    }
    await this.repo.remove(item);
  }
}

// POST   /question-bank              — สร้าง draft (ขั้นตอน 1-9: Product,
//                                       Question Code (auto), ประเภทคำถาม,
//                                       คำถาม, ตัวเลือก, คำตอบถูก, คำอธิบายเฉลย,
//                                       ระดับความยาก, Skill)
// GET    /question-bank               — list พร้อม filter (status/productId/skillId/difficulty)
// GET    /question-bank/:id           — ดูรายการเดียว
// PATCH  /question-bank/:id           — แก้ไข (เฉพาะ draft/rejected)
// POST   /question-bank/:id/submit    — ส่ง Review (ขั้นตอน 10)
// PATCH  /question-bank/:id/decide    — อนุมัติ/ปฏิเสธเข้าคลังคำถาม (ขั้นตอน 11)
// DELETE /question-bank/:id           — ลบ (เฉพาะ draft)
@Controller("question-bank")
@Roles("admin")
export class QuestionBankController {
  constructor(private readonly service: QuestionBankService) {}

  @Post()
  create(@Body() dto: CreateQuestionDto, @Req() req: any) {
    return this.service.create(req.user.sub, dto);
  }

  @Get()
  list(
    @Query("status") status?: string,
    @Query("productId") productId?: string,
    @Query("skillId") skillId?: string,
    @Query("difficulty") difficulty?: string
  ) {
    return this.service.list({ status, productId, skillId, difficulty });
  }

  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.service.findOne(id);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() dto: UpdateQuestionDto) {
    return this.service.update(id, dto);
  }

  @Post(":id/submit")
  submit(@Param("id") id: string) {
    return this.service.submit(id);
  }

  @Patch(":id/decide")
  decide(@Param("id") id: string, @Body() dto: DecideQuestionDto, @Req() req: any) {
    return this.service.decide(id, req.user.sub, dto);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.service.remove(id);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([QuestionBankItem])],
  controllers: [QuestionBankController],
  providers: [QuestionBankService],
})
export class QuestionBankModule {}
