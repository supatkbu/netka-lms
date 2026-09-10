import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, Post, Req, Res, UploadedFile, UseInterceptors } from "@nestjs/common";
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
import { AuditModule } from "../audit/audit.module";
import { AuditService } from "../audit/audit.service";
import { LogsPiiAccess } from "../audit/pii-access.decorator";
import { UserDeletionRequest } from "./user-deletion-request.entity";
import { UserDeletionController } from "./user-deletion.controller";
import { UserDeletionService } from "./user-deletion.service";

// เดียวกับ employees_template.csv แต่มีแถวตัวอย่างที่กรอกครบ (org_unit_slug=hrm
// เป็น slug จริงจาก org_unit_slugs_reference.csv) ให้แอดมินเห็นรูปแบบข้อมูล
// ที่ถูกต้องก่อนแก้เป็นของจริง — ต้องลบแถวตัวอย่างนี้ออกก่อนอัปโหลดจริง
// ไม่งั้น BulkImportService.import จะพยายามสร้างผู้ใช้ "somchai.j" จริง
const TEMPLATE_CSV =
  "username,first_name,last_name,email,org_unit_slug,position,role_level,department\n" +
  "somchai.j,Somchai,Jaidee,somchai.j@netka.example,hrm,HR Officer,employee,Marketing\n";

const TIER_ROLES = ["employee", "manager", "executive", "admin"];

interface EmployeeRow {
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  org_unit_slug: string;
  position: string;
  role_level: string;
  // Added alongside the CSV-path user_department fix below — see the
  // DEPARTMENTS.includes() check and setUserDepartment() call in import().
  department: string;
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

// Same shape as CreateEmployeeDto MINUS username/firstName/lastName/email —
// this is for a user Keycloak's "microsoft" IdP broker already created a
// local account for on their first Entra ID SSO login. Nothing in this app
// ever runs for that broker-created-account event, so the person can log in
// but has no user_department row, no user_org_units row, and no realm role
// tier beyond the built-in default-roles-netka-academy — invisible on the
// admin employee directory and unauthorized for almost everything. Confirmed
// 3 ก.ย. 2569 against a real user, fixed by hand that day via direct
// DB/Keycloak-admin-API writes before this endpoint existed — see
// claimPendingSsoUser() below, which does the exact same 3 writes through
// the normal service layer instead of raw SQL.
class ClaimPendingSsoUserDto {
  @IsIn(TIER_ROLES, { message: `role_level ต้องเป็นหนึ่งใน ${TIER_ROLES.join("/")}` }) roleLevel: string;
  @IsString() @IsNotEmpty({ message: "org_unit_slug ห้ามว่าง" }) orgUnitId: string;
  @IsIn(DEPARTMENTS, { message: `department ต้องเป็นหนึ่งใน ${DEPARTMENTS.join(", ")}` }) department: Department;
  @IsOptional() @IsString() position?: string;

  // Same convention as CreateEmployeeDto.createdByDisplayName above — req.user
  // only carries sub/email/roles, not a display name.
  @IsOptional() @IsString() changedByDisplayName?: string;
}

// Body for both POST .../deactivate and POST .../reactivate — same shape as
// SetRoleTierDto's display-name convention (permissions.controller.ts):
// req.user only carries sub/email/roles (see keycloak.guard.ts), not a
// display name, so the acting admin's name for the audit-log row comes from
// the frontend's session instead.
class SetAccountStatusDto {
  @IsOptional()
  @IsString()
  changedByDisplayName?: string;

  @IsOptional()
  @IsString()
  targetUserDisplayName?: string;
}

// CSV columns: username,first_name,last_name,email,org_unit_slug,position,role_level,department
// เดียวกับ import-employees.script.ts (employees_template.csv) — ปุ่มนี้ทำสิ่งเดียวกัน
// แค่เรียกผ่าน HTTP endpoint แทน CLI, ใช้ KeycloakAdminClient/TypeORM repo แทน
// raw fetch + pg.Client ตรงๆ ให้ตรง pattern มาตรฐานของโปรเจกต์
// (department เพิ่มเข้ามาทีหลัง import-employees.script.ts เดิม — ปิด gap ที่แถวนี้
// เคยไม่มี user_department เลย ดู setUserDepartment() ใน import() ด้านล่าง)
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
    private departments: DepartmentService,
    private audit: AuditService,
    private deletions: UserDeletionService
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
        if (!DEPARTMENTS.includes(row.department as Department)) {
          throw new Error(`department "${row.department}" ไม่ถูกต้อง (ต้องเป็นหนึ่งใน ${DEPARTMENTS.join(", ")})`);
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
        // Same user_department write as createEmployee() does below — this was
        // previously missing here, which left every CSV-imported user with no
        // user_department row and therefore invisible to DashboardService's
        // inScope() gate and any department-targeted mandatory-learning rule
        // (see CreateEmployeeDto comment above and NETKA_IMPROVEMENTS.md).
        await this.departments.setUserDepartment(userId, row.department as Department, row.position || undefined, importedBy);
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

  // Every Keycloak realm user with NO user_department row — i.e. every
  // account the "microsoft" IdP broker auto-created on first SSO login (or
  // any other path) that an admin has never run through createEmployee()/
  // import()/claimPendingSsoUser() below. user_department is the right
  // table to diff against (not user_org_units, not role mappings) because
  // DepartmentService.setUserDepartment() is the one write every one of
  // those 3 provisioning paths always performs — see CreateEmployeeDto's
  // comment above for why that row specifically is the "fully provisioned"
  // marker this app already relies on elsewhere (DashboardService.inScope()).
  //
  // N+1 federated-identity lookup below is deliberately fine here: this list
  // is already filtered down to the small "not yet set up" subset (a
  // handful of people at a time in practice), not the full realm (~55
  // employees) — no pagination/batching needed at this scale.
  async listPendingSsoUsers(): Promise<
    {
      userId: string;
      username: string;
      email?: string;
      firstName?: string;
      lastName?: string;
      createdAt?: string;
      isFederated: boolean;
      identityProvider?: string;
    }[]
  > {
    const [users, depts] = await Promise.all([this.keycloak.listAllUsers(), this.departments.listAllUserDepartments()]);
    const claimedUserIds = new Set(depts.map((d) => d.userId));
    const candidates = users
      .filter((u) => !claimedUserIds.has(u.id))
      // Newest account first — the admin most likely cares about who just
      // signed up, not a stale account nobody's gotten around to fixing.
      .sort((a, b) => (b.createdTimestamp ?? 0) - (a.createdTimestamp ?? 0));

    return Promise.all(
      candidates.map(async (u) => {
        const identities = await this.keycloak.getUserFederatedIdentities(u.id);
        return {
          userId: u.id,
          username: u.username,
          email: u.email,
          firstName: u.firstName,
          lastName: u.lastName,
          createdAt: u.createdTimestamp ? new Date(u.createdTimestamp).toISOString() : undefined,
          isFederated: identities.length > 0,
          identityProvider: identities[0]?.identityProvider,
        };
      })
    );
  }

  // Resolves one pending-SSO account (see listPendingSsoUsers above) into a
  // fully provisioned employee — same role/department/org-unit writes as
  // createEmployee(), MINUS Keycloak user creation and therefore MINUS the
  // rollback-delete-on-failure step: the Keycloak account here already
  // exists (created by the "microsoft" IdP broker on first login, not by
  // this app), so there is no new Keycloak account to clean up if this
  // fails partway — a failure just leaves the person exactly as "pending"
  // as they were before, safe to retry.
  async claimPendingSsoUser(
    userId: string,
    dto: ClaimPendingSsoUserDto,
    changedBy?: string,
    changedByDisplayName?: string
  ): Promise<{ userId: string; roleLevel: string; department: Department; position?: string; orgUnitId: string }> {
    const user = await this.keycloak.getUser(userId);
    if (!user) throw new NotFoundException(`ไม่พบผู้ใช้นี้ใน Keycloak (userId: ${userId})`);

    const orgUnit = await this.orgUnitRepo.findOneBy({ orgUnitId: dto.orgUnitId });
    if (!orgUnit) throw new BadRequestException(`org_unit_slug "${dto.orgUnitId}" ไม่มีอยู่จริง`);

    await this.keycloak.setUserRealmRole(userId, dto.roleLevel, TIER_ROLES);
    await this.departments.setUserDepartment(userId, dto.department, dto.position, changedBy, changedByDisplayName);
    await this.userOrgUnitRepo.save(
      this.userOrgUnitRepo.create({ userId, orgUnitId: dto.orgUnitId, position: dto.position || undefined })
    );

    return { userId, roleLevel: dto.roleLevel, department: dto.department, position: dto.position, orgUnitId: dto.orgUnitId };
  }

  // Real Keycloak enabled/disabled flag for one user — used by the admin
  // user-detail page to render the correct "ปิดใช้งานบัญชี" vs
  // "เปิดใช้งานอีกครั้ง" button without guessing from local state.
  async getEmployeeStatus(userId: string): Promise<{
    userId: string;
    enabled: boolean;
    deletionStatus?: "pending" | "processing";
    deletionScheduledFor?: Date;
  }> {
    const [user, deletion] = await Promise.all([this.keycloak.getUser(userId), this.deletions.getPending(userId)]);
    if (!user) throw new NotFoundException(`ไม่พบผู้ใช้นี้ใน Keycloak (userId: ${userId})`);
    return {
      userId,
      enabled: user.enabled ?? true,
      deletionStatus: deletion?.status as "pending" | "processing" | undefined,
      deletionScheduledFor: deletion?.scheduledFor,
    };
  }

  // Safe "remove an employee" default — see keycloak-admin.client.ts's
  // setUserEnabled() header comment for the full reasoning: this only flips
  // Keycloak's own login gate. It deliberately does NOT touch
  // user_department/team_membership/enrollments/quiz_attempts/certificates/
  // org_audit_logs/pii_access_logs/PDPA consent history — every one of
  // those rows is keyed by this same userId and stays exactly as it was, so
  // a deactivated employee's manager/HR can still see their real learning
  // history. True hard-delete (of the Keycloak account, or of any of that
  // historical data) is a separate, more destructive action this method
  // never performs.
  async deactivateEmployee(
    userId: string,
    changedBy?: string,
    changedByDisplayName?: string,
    targetUserDisplayName?: string
  ): Promise<{ userId: string; enabled: boolean }> {
    const user = await this.keycloak.getUser(userId);
    if (!user) throw new NotFoundException(`ไม่พบผู้ใช้นี้ใน Keycloak (userId: ${userId})`);
    await this.keycloak.setUserEnabled(userId, false);
    if (changedBy) {
      await this.audit.record({
        targetUserId: userId,
        targetUserDisplayName,
        field: "accountStatus",
        oldValue: "active",
        newValue: "deactivated",
        changedBy,
        changedByDisplayName,
      });
    }
    return { userId, enabled: false };
  }

  // Reinstates a previously deactivated employee's login — same Keycloak
  // enabled flag, reversed. Nothing else needs restoring: department/team/
  // enrollment rows were never touched by deactivateEmployee() above.
  async reactivateEmployee(
    userId: string,
    changedBy?: string,
    changedByDisplayName?: string,
    targetUserDisplayName?: string
  ): Promise<{ userId: string; enabled: boolean }> {
    if (await this.deletions.getPending(userId)) {
      throw new BadRequestException("บัญชีนี้อยู่ในสถานะรอลบ กรุณายกเลิกการลบก่อนเปิดใช้งาน");
    }
    const user = await this.keycloak.getUser(userId);
    if (!user) throw new NotFoundException(`ไม่พบผู้ใช้นี้ใน Keycloak (userId: ${userId})`);
    await this.keycloak.setUserEnabled(userId, true);
    if (changedBy) {
      await this.audit.record({
        targetUserId: userId,
        targetUserDisplayName,
        field: "accountStatus",
        oldValue: "deactivated",
        newValue: "active",
        changedBy,
        changedByDisplayName,
      });
    }
    return { userId, enabled: true };
  }
}

// POST /org-units/employees               — admin สร้างพนักงานทีละคน (Keycloak + role + แผนก + หน่วยงาน)
// POST /org-units/employees/bulk-import   — admin อัปโหลด CSV นำเข้าพนักงานเป็นชุด
// GET  /org-units/employees/import-jobs   — ประวัติการนำเข้า
// GET  /org-units/employees/import-template — CSV เปล่า (แถวตัวอย่าง 1 แถว) ให้โหลดไปกรอก
// GET  /org-units/employees/:userId/status     — สถานะบัญชี Keycloak ปัจจุบัน (enabled/disabled)
// POST /org-units/employees/:userId/deactivate — "ลบ/ปิดใช้งาน" พนักงาน (safe default — ดู
//   BulkImportService.deactivateEmployee: ปิดล็อกอินเท่านั้น ไม่แตะประวัติการเรียน/audit log)
// POST /org-units/employees/:userId/reactivate — เปิดใช้งานอีกครั้ง
// GET  /org-units/employees/pending-sso   — รายชื่อบัญชี Keycloak ที่ Microsoft Entra ID SSO broker
//   สร้างอัตโนมัติตอน login ครั้งแรก แต่ยังไม่มีแถวใน user_department (แอดมินยังไม่ได้ตั้งค่า
//   บทบาท/แผนก/หน่วยงาน) — ดู BulkImportService.listPendingSsoUsers
// POST /org-units/employees/:userId/claim — แอดมิน "รับรอง" บัญชี pending-SSO ข้างต้น กำหนด
//   บทบาท/แผนก/หน่วยงานให้ครบ โดยไม่สร้างบัญชี Keycloak ใหม่ (มีอยู่แล้วจาก SSO) — ดู
//   BulkImportService.claimPendingSsoUser
@Controller("org-units/employees")
export class BulkImportController {
  constructor(private readonly service: BulkImportService) {}

  @Post()
  @Roles("admin")
  createEmployee(@Body() dto: CreateEmployeeDto, @Req() req: any) {
    return this.service.createEmployee(dto, req.user?.sub, dto.createdByDisplayName);
  }

  // Static "pending-sso" segment is declared before any single-segment
  // ":userId" route would be (there isn't one on this controller, but this
  // keeps the ordering safe if one's ever added) — Nest matches routes in
  // declaration order, so a literal segment always needs to come first.
  @Get("pending-sso")
  @Roles("admin")
  pendingSso() {
    return this.service.listPendingSsoUsers();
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

  // Real account-enabled flag from Keycloak, not a locally-invented status
  // field — mirrors permissions.controller.ts's GET :userId/role-tier.
  @Get(":userId/status")
  @Roles("admin")
  @LogsPiiAccess()
  status(@Param("userId") userId: string) {
    return this.service.getEmployeeStatus(userId);
  }

  // The "remove employee" action in /admin/users/:userId — see
  // BulkImportService.deactivateEmployee for why this disables Keycloak
  // login instead of deleting anything (PDPA/audit history preservation).
  @Post(":userId/deactivate")
  @Roles("admin")
  @LogsPiiAccess()
  deactivate(@Param("userId") userId: string, @Body() dto: SetAccountStatusDto, @Req() req: any) {
    return this.service.deactivateEmployee(userId, req.user?.sub, dto.changedByDisplayName, dto.targetUserDisplayName);
  }

  @Post(":userId/reactivate")
  @Roles("admin")
  @LogsPiiAccess()
  reactivate(@Param("userId") userId: string, @Body() dto: SetAccountStatusDto, @Req() req: any) {
    return this.service.reactivateEmployee(userId, req.user?.sub, dto.changedByDisplayName, dto.targetUserDisplayName);
  }

  // Turns one pending-SSO row from GET pending-sso above into a fully
  // provisioned employee — see BulkImportService.claimPendingSsoUser.
  @Post(":userId/claim")
  @Roles("admin")
  @LogsPiiAccess()
  claim(@Param("userId") userId: string, @Body() dto: ClaimPendingSsoUserDto, @Req() req: any) {
    return this.service.claimPendingSsoUser(userId, dto, req.user?.sub, dto.changedByDisplayName);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([OrgUnit, UserOrgUnit, ImportJob, UserDeletionRequest]), DepartmentModule, AuditModule],
  controllers: [BulkImportController, UserDeletionController],
  providers: [BulkImportService, UserDeletionService, KeycloakAdminClient],
})
export class BulkImportModule {}
