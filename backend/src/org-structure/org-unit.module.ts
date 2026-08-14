import { Body, Controller, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Query, Req } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { Roles } from "../auth/roles.guard";
import { OrgUnit } from "./org-unit.entity";
import {
  CaseStudy,
  CaseStudyClassification,
  DepartmentOrgUnitMap,
  OrgUnitCourseRequirement,
  RequirementType,
  UserOrgUnit,
} from "./org-structure.entities";

class CreateRequirementDto {
  @IsString() @IsNotEmpty() orgUnitId: string;
  @IsString() @IsNotEmpty() courseId: string;
  @IsOptional() @IsIn(["mandatory", "recommended"]) requirementType?: RequirementType;
  @IsOptional() @IsInt() deadlineDays?: number;
  @IsOptional() @IsString() effectiveFrom?: string;
  @IsOptional() @IsString() effectiveTo?: string;
  @IsOptional() @IsBoolean() includeDescendants?: boolean;
}

class ConfirmMapDto {
  @IsOptional() @IsString() orgUnitId?: string;
  @IsOptional() @IsString() note?: string;
}

class CreateCaseStudyDto {
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsNotEmpty() summary: string;
  @IsOptional() @IsString() lessonLearned?: string;
  @IsOptional() @IsIn(["public", "internal", "restricted"]) classification?: CaseStudyClassification;
  @IsOptional() @IsString() productId?: string;
  @IsOptional() @IsString() courseId?: string;
  @IsOptional() @IsString() sourceOrgUnitId?: string;
}

// Phase 1 ของ migration flow (Extract → Map → Bridge) — additive only:
// nothing here changes how the running enum-based system behaves. Cutover
// (retargeting enrollment sync onto org_unit_course_requirements) is a
// separate later phase, gated on every map row having needsConfirmation=false.
@Injectable()
export class OrgUnitService {
  constructor(
    @InjectRepository(OrgUnit) private unitRepo: Repository<OrgUnit>,
    @InjectRepository(DepartmentOrgUnitMap) private mapRepo: Repository<DepartmentOrgUnitMap>,
    @InjectRepository(UserOrgUnit) private userRepo: Repository<UserOrgUnit>,
    @InjectRepository(OrgUnitCourseRequirement) private reqRepo: Repository<OrgUnitCourseRequirement>,
    @InjectRepository(CaseStudy) private caseRepo: Repository<CaseStudy>
  ) {}

  listUnits(): Promise<OrgUnit[]> {
    return this.unitRepo.find({ order: { sortOrder: "ASC", orgUnitId: "ASC" } });
  }

  // หน่วยงานนี้ + ทุกหน่วยใต้มัน (ใช้ตอน resolve requirement ที่
  // includeDescendants=true) — one recursive CTE, the tree's whole payoff.
  async listDescendantIds(orgUnitId: string): Promise<string[]> {
    const rows: { orgUnitId: string }[] = await this.unitRepo.query(
      `WITH RECURSIVE sub AS (
         SELECT "orgUnitId" FROM org_units WHERE "orgUnitId" = $1
         UNION ALL
         SELECT o."orgUnitId" FROM org_units o JOIN sub s ON o."parentId" = s."orgUnitId"
       ) SELECT "orgUnitId" FROM sub`,
      [orgUnitId]
    );
    return rows.map((r) => r.orgUnitId);
  }

  listMap(): Promise<DepartmentOrgUnitMap[]> {
    return this.mapRepo.find({ order: { department: "ASC" } });
  }

  async confirmMap(department: string, dto: ConfirmMapDto, confirmedBy?: string): Promise<DepartmentOrgUnitMap> {
    const row = await this.mapRepo.findOneBy({ department });
    if (!row) throw new NotFoundException(`No mapping row for department "${department}"`);
    if (dto.orgUnitId) row.orgUnitId = dto.orgUnitId;
    if (dto.note !== undefined) row.note = dto.note;
    row.needsConfirmation = false;
    row.confirmedBy = confirmedBy;
    row.confirmedAt = new Date();
    return this.mapRepo.save(row);
  }

  listRequirements(orgUnitId?: string): Promise<OrgUnitCourseRequirement[]> {
    return this.reqRepo.find({
      where: orgUnitId ? { orgUnitId } : {},
      order: { createdAt: "DESC" },
    });
  }

  createRequirement(dto: CreateRequirementDto, createdBy?: string): Promise<OrgUnitCourseRequirement> {
    return this.reqRepo.save({ ...dto, createdBy });
  }

  listCaseStudies(): Promise<CaseStudy[]> {
    return this.caseRepo.find({ order: { createdAt: "DESC" } });
  }

  createCaseStudy(dto: CreateCaseStudyDto, createdBy?: string): Promise<CaseStudy> {
    return this.caseRepo.save({ ...dto, createdBy });
  }
}

// GET   /org-units                     — ทั้งต้นไม้ (flat list พร้อม parentId)
// GET   /org-units/map                 — สถานะ mapping enum เดิม → หน่วยงานใหม่
// PATCH /org-units/map/:department     — HR/แอดมินยืนยัน mapping (ปลด needsConfirmation)
// GET   /org-units/requirements        — กฎกำหนดวิชาต่อหน่วยงาน (?orgUnitId= กรองได้)
// POST  /org-units/requirements        — สร้างกฎ (admin)
// GET   /org-units/case-studies        — case study จากงานจริง
// POST  /org-units/case-studies        — บันทึก case study (admin/manager)
@Controller("org-units")
export class OrgUnitController {
  constructor(private readonly service: OrgUnitService) {}

  @Get()
  list() {
    return this.service.listUnits();
  }

  @Get("map")
  @Roles("admin")
  map() {
    return this.service.listMap();
  }

  @Patch("map/:department")
  @Roles("admin")
  confirm(@Param("department") department: string, @Body() dto: ConfirmMapDto, @Req() req: any) {
    return this.service.confirmMap(department, dto, req.user?.sub);
  }

  @Get("requirements")
  @Roles("admin")
  requirements(@Query("orgUnitId") orgUnitId?: string) {
    return this.service.listRequirements(orgUnitId);
  }

  @Post("requirements")
  @Roles("admin")
  createRequirement(@Body() dto: CreateRequirementDto, @Req() req: any) {
    return this.service.createRequirement(dto, req.user?.sub);
  }

  @Get("case-studies")
  caseStudies() {
    return this.service.listCaseStudies();
  }

  @Post("case-studies")
  @Roles("manager", "admin")
  createCaseStudy(@Body() dto: CreateCaseStudyDto, @Req() req: any) {
    return this.service.createCaseStudy(dto, req.user?.sub);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([OrgUnit, DepartmentOrgUnitMap, UserOrgUnit, OrgUnitCourseRequirement, CaseStudy])],
  controllers: [OrgUnitController],
  providers: [OrgUnitService],
  exports: [OrgUnitService],
})
export class OrgUnitModule {}
