import { BadRequestException, Body, Controller, Get, Injectable, Module, Post, Req, Res, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { Response } from "express";
import { Repository } from "typeorm";
import { Roles } from "../auth/roles.guard";
import { KeycloakAdminClient } from "../common/keycloak/keycloak-admin.client";
import { OrgUnit } from "./org-unit.entity";
import { UserOrgUnit } from "./org-structure.entities";
import { ImportJob } from "./import-job.entity";
import { DepartmentModule } from "../department/department.module";
import { DepartmentService } from "../department/department.service";
import { DEPARTMENTS, Department } from "../department/user-department.entity";

// เดียวกับ employees_template.csv แต่มีแถวตัวอย่างที่กรอกครบ (org_unit_slug=hrm
// เป็น slug จริงจาก org_unit_slugs_reference.csv) ให้แอดมินเห็นรูปแบบข้อมูล
// ที่ถูกต้องก่อนแก้เป็นของจริง — ต้องลบแถวตัวอย่างนี้ออกก่อนอัปโหลดจริง
// ไม่งั้น BulkImportService.import จะพยายามสร้างผู้ใช้ "somchai.j" จริง
const TEMPLATE_CSV =
  "username,first_name,last_name,email,org_unit_slug,position,role_level\n" +
  "somchai.j,Somchai,Jaidee,somchai.j@netka.example,hrm,HR Officer,employee\n";

const TIER_ROLES = ["employee", "manager", "executive", "admin"];

interface EmployeeRow {
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  org_unit_slug: string;
  position: string;
  role_level: string;
}

// Single-user counterpart to the CSV bulk-import row above — same fields,
// camelCase JSON body instead of a CSV row, validated up front by
// class-validator (bulk-import can't do this since it parses free-text CSV
// cells; a real typed JSON endpoint should). department is required here
// (unlike the CSV path) specifically to close the "invisible on the
// Executive Dashboard" gap: DashboardService's inScope() gate requires a
// user_department row for a user to show up in ANY report, and bulk-import
// never wrote one — see createEmployee() below.
class CreateEmployeeDto {
  @IsString() @IsNotEmpty({ message: "username ห้ามว่าง" }) username: string;
  @IsOptional() @IsString() firstName?: string;
  @IsOptional() @IsString() lastName?: string;
  @IsOptional() @IsString() email?: string;
  @IsIn(TIER_ROLES, { message: `role_level ต้องเป็นหนึ่งใน ${TIER_ROLES.join("/")}` }) roleLevel: string;
  @IsString() @IsNotEmpty({ message: "org_unit_slug ห้ามว่าง" }) orgUnitId: string;
  @IsIn(DEPARTMENTS, { message: `department ต้องเป็นหนึ่งใน ${DEPARTMENTS.join(", ")}` }) department: Department;
  @IsOptional() @IsString() position?: string;

  // Display name of the admin performing this action, for the audit-log
  // entry DepartmentService.setUserDepartment writes — req.user only carries
  // sub/email/roles (see keycloak.guard.ts), not a display name, so this
  // follows the same body-field convention as DepartmentController's
  // SetDepartmentDto.changedByDisplayName (frontend sends session.user.name).
  @IsOptional() @IsString() createdByDisplayName?: string;
}

// CSV columns: username,first_name,last_name,email,org_unit_slug,position,role_level
// เดียวกับ import-employees.script.ts (employees_template.csv) — ปุ่มนี้ทำสิ่งเดียวกัน
// แค่เรียกผ่าน HTTP endpoint แทน CLI, ใช้ KeycloakAdminClient/TypeORM repo แทน
// raw fetch + pg.Client ตรงๆ ให้ตรง pattern มาตรฐานของโปรเจกต์
function parseCsv(buffer: Buffer): EmployeeRow[] {
  const lines = buffer.toString("utf-8").split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const headers = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((c) => c.trim());
    return Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ""])) as unknown as EmployeeRow;
  });
}

@Injectable()
export class BulkImportService {
  constructor(
    @InjectRepository(OrgUnit) private orgUnitRepo: Repository<OrgUnit>,
    @InjectRepository(UserOrgUnit) private userOrgUnitRepo: Repository<UserOrgUnit>,
    @InjectRepository(ImportJob) private jobRepo: Repository<ImportJob>,
    private keycloak: KeycloakAdminClient,
    private departments: DepartmentService
  ) {}

  // Return type extends ImportJob with an extra `temporaryPassword` per
  // *successful* result row — this is deliberately NOT part of what gets
  // persisted to import_jobs.results (see below): random passwords must
  // only ever be shown once to the admin who just ran this import, never
  // sit in the DB where any future GET /import-jobs call could re-read
  // them. list()/history callers get the plain persisted ImportJob (no
  // passwords); only the immediate response to this call carries them.
  async import(
    file: Express.Multer.File,
    importedBy: string
  ): Promise<ImportJob & { results: (ImportJob["results"][number] & { temporaryPassword?: string })[] }> {
    if (!file) throw new BadRequestException("ต้องแนบไฟล์ CSV");
    const rows = parseCsv(file.buffer);
    const results: ImportJob["results"] = [];
    const passwordsByRow = new Map<number, string>();

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNumber = i + 2; // +1 header, +1 1-indexed
      try {
        if (!TIER_ROLES.includes(row.role_level)) {
          throw new Error(`role_level "${row.role_level}" ไม่ถูกต้อง (ต้องเป็น ${TIER_ROLES.join("/")})`);
        }
        const orgUnit = await this.orgUnitRepo.findOneBy({ orgUnitId: row.org_unit_slug });
        if (!orgUnit) throw new Error(`org_unit_slug "${row.org_unit_slug}" ไม่มีอยู่จริง`);

        const { userId, temporaryPassword } = await this.keycloak.createUser({
          username: row.username,
          firstName: row.first_name,
          lastName: row.last_name,
          email: row.email,
        });
        await this.keycloak.setUserRealmRole(userId, row.role_level, TIER_ROLES);
        await this.userOrgUnitRepo.save(
          this.userOrgUnitRepo.create({ userId, orgUnitId: row.org_unit_slug, position: row.position || undefined })
        );
        results.push({ row: rowNumber, username: row.username, ok: true });
        passwordsByRow.set(rowNumber, temporaryPassword);
      } catch (err: any) {
        results.push({ row: rowNumber, username: row.username, ok: false, error: err.message });
      }
    }

    const successCount = results.filter((r) => r.ok).length;
    const savedJob = await this.jobRepo.save(
      this.jobRepo.create({
        fileName: file.originalname,
        totalRows: rows.length,
        successCount,
        failCount: rows.length - successCount,
        results,
        importedBy,
      })
    );

    return {
      ...savedJob,
      results: results.map((r) => ({ ...r, temporaryPassword: passwordsByRow.get(r.row) })),
    };
  }

  list(): Promise<ImportJob[]> {
    return this.jobRepo.find({ order: { createdAt: "DESC" }, take: 50 });
  }

  // Single-user create (admin UI "add one employee" form) — same validate →
  // Keycloak → role → org-unit sequence as import() above, PLUS a
  // user_department write that the CSV path is missing (see CreateEmployeeDto
  // comment). If anything after Keycloak user creation fails, the Keycloak
  // account is deleted again so we never leave a half-provisioned login with
  // no role/department — better a clean failure the admin can retry than a
  // ghost account invisible in every report but still able to log in.
  async createEmployee(
    dto: CreateEmployeeDto,
    createdBy?: string,
    createdByDisplayName?: string
  ): Promise<{ userId: string; username: string; roleLevel: string; department: Department; orgUnitId: string; temporaryPassword: string }> {
    const orgUnit = await this.orgUnitRepo.findOneBy({ orgUnitId: dto.orgUnitId });
    if (!orgUnit) throw new BadRequestException(`org_unit_slug "${dto.orgUnitId}" ไม่มีอยู่จริง`);

    // createUser() itself throws a specific Thai 409 message for a duplicate
    // username — let that propagate as-is rather than wrapping it.
    const { userId, temporaryPassword } = await this.keycloak.createUser({
      username: dto.username,
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
    });

    try {
      await this.keycloak.setUserRealmRole(userId, dto.roleLevel, TIER_ROLES);
      await this.departments.setUserDepartment(userId, dto.department, dto.position, createdBy, createdByDisplayName);
      await this.userOrgUnitRepo.save(
        this.userOrgUnitRepo.create({ userId, orgUnitId: dto.orgUnitId, position: dto.position || undefined })
      );
    } catch (err: any) {
      let cleanupNote: string;
      try {
        await this.keycloak.deleteUser(userId);
        cleanupNote = `บัญชี Keycloak "${dto.username}" ที่สร้างไว้ถูกยกเลิกเรียบร้อยแล้ว (rollback สำเร็จ) — ไม่มีบัญชีค้างอยู่ในระบบ`;
      } catch (cleanupErr: any) {
        cleanupNote =
          `คำเตือน: ยกเลิกบัญชี Keycloak "${dto.username}" (userId: ${userId}) ไม่สำเร็จ — ` +
          `บัญชีนี้ยังอยู่ใน Keycloak แต่ยังไม่มี role/แผนก/หน่วยงาน กรุณาตรวจสอบและลบด้วยตนเองที่ Keycloak admin console: ${cleanupErr.message}`;
      }
      throw new BadRequestException(
        `สร้างผู้ใช้ "${dto.username}" ไม่สำเร็จระหว่างขั้นตอนกำหนดสิทธิ์/แผนก/หน่วยงาน: ${err.message} — ${cleanupNote}`
      );
    }

    return {
      userId,
      username: dto.username,
      roleLevel: dto.roleLevel,
      department: dto.department,
      orgUnitId: dto.orgUnitId,
      temporaryPassword,
    };
  }
}

// POST /org-units/employees               — admin สร้างพนักงานทีละคน (Keycloak + role + แผนก + หน่วยงาน)
// POST /org-units/employees/bulk-import   — admin อัปโหลด CSV นำเข้าพนักงานเป็นชุด
// GET  /org-units/employees/import-jobs   — ประวัติการนำเข้า
// GET  /org-units/employees/import-template — CSV เปล่า (แถวตัวอย่าง 1 แถว) ให้โหลดไปกรอก
@Controller("org-units/employees")
export class BulkImportController {
  constructor(private readonly service: BulkImportService) {}

  @Post()
  @Roles("admin")
  createEmployee(@Body() dto: CreateEmployeeDto, @Req() req: any) {
    return this.service.createEmployee(dto, req.user?.sub, dto.createdByDisplayName);
  }

  @Get("import-template")
  @Roles("admin")
  template(@Res() res: Response) {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="employees_template.csv"');
    res.send(TEMPLATE_CSV);
  }

  @Post("bulk-import")
  @Roles("admin")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 5 * 1024 * 1024 } }))
  import(@UploadedFile() file: Express.Multer.File, @Req() req: any) {
    return this.service.import(file, req.user.sub);
  }

  @Get("import-jobs")
  @Roles("admin")
  jobs() {
    return this.service.list();
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([OrgUnit, UserOrgUnit, ImportJob]), DepartmentModule],
  controllers: [BulkImportController],
  providers: [BulkImportService, KeycloakAdminClient],
})
export class BulkImportModule {}
