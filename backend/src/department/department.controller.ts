import { Body, Controller, ForbiddenException, Get, Param, Put, Req } from "@nestjs/common";
import { IsIn, IsOptional, IsString } from "class-validator";
import { DepartmentService } from "./department.service";
import { Department, DEPARTMENTS } from "./user-department.entity";
import { Roles } from "../auth/roles.guard";
import { LogsPiiAccess } from "../audit/pii-access.decorator";

class SetDepartmentDto {
  @IsIn(DEPARTMENTS)
  department: Department;

  // Job title (see role-tiers for the reference list) — optional so the
  // existing department-only callers keep working unchanged.
  @IsOptional()
  @IsString()
  position?: string;

  @IsOptional()
  @IsString()
  changedByDisplayName?: string;
}

// PUT /departments/users/:userId — admin assigns a user's department (no
// HRIS feed exists yet, see user-department.entity.ts)
// GET /departments/users/:userId — look up a user's current department
//
// Real org/HR data — every route here is @LogsPiiAccess()-tagged (see
// audit/pii-access.decorator.ts) so PiiAccessInterceptor records who
// looked at/changed whose department assignment, and when.
@Controller("departments/users")
export class DepartmentController {
  constructor(private readonly service: DepartmentService) {}

  @Put(":userId")
  @Roles("admin")
  @LogsPiiAccess()
  set(@Param("userId") userId: string, @Body() dto: SetDepartmentDto, @Req() req: any) {
    return this.service.setUserDepartment(userId, dto.department, dto.position, req.user?.sub, dto.changedByDisplayName);
  }

  // Previously no ownership check — any logged-in user could pass ANY
  // OTHER user's userId and read their department/position. Self-or-admin
  // only (unlike the admin-only PUT/list routes above/below) — the account
  // settings page needs a real employee to read their own department here.
  @Get(":userId")
  @LogsPiiAccess()
  get(@Param("userId") userId: string, @Req() req: any) {
    const isAdmin = req.user?.roles?.includes("admin");
    if (!isAdmin && req.user?.sub !== userId) {
      throw new ForbiddenException("ดูข้อมูลแผนกของผู้อื่นไม่ได้");
    }
    return this.service.getUserDepartment(userId);
  }

  // Every real UserDepartment row — powers the /admin/users directory table
  // (joined client-side with role/team data), same bulk-read convention as
  // TeamController.listEmployees.
  @Get()
  @Roles("admin")
  listAll() {
    return this.service.listAllUserDepartments();
  }
}
