import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { UserDepartment, Department } from "./user-department.entity";
import { MandatoryCourseRule } from "./mandatory-course-rule.entity";
import { MandatoryLearningRule } from "./mandatory-learning-rule.entity";
import { KeycloakAdminClient } from "../common/keycloak/keycloak-admin.client";
import { AuditService } from "../audit/audit.service";

export interface RuleCourseTarget {
  courseId: string;
  deadlineDays: number;
}

@Injectable()
export class DepartmentService {
  constructor(
    @InjectRepository(UserDepartment) private userDeptRepo: Repository<UserDepartment>,
    @InjectRepository(MandatoryCourseRule) private ruleRepo: Repository<MandatoryCourseRule>,
    @InjectRepository(MandatoryLearningRule) private learningRuleRepo: Repository<MandatoryLearningRule>,
    private keycloakAdmin: KeycloakAdminClient,
    private audit: AuditService
  ) {}

  // No local "Users" table exists (Keycloak is the only real source of
  // identity) — without this, a typo'd/mistyped userId (e.g. a username
  // instead of the real Keycloak UUID) silently saves and then shows up
  // forever as an unresolvable "-" row on the Executive Dashboard's
  // employee list, with no way to tell it apart from a real employee.
  private async assertRealUser(userId: string): Promise<void> {
    const users = await this.keycloakAdmin.listAllUsers();
    if (!users.some((u) => u.id === userId)) {
      throw new BadRequestException(`ไม่พบผู้ใช้นี้ใน Keycloak (userId: ${userId}) — กรุณาตรวจสอบ Keycloak user id ให้ถูกต้อง`);
    }
  }

  async setUserDepartment(
    userId: string,
    department: Department,
    position?: string,
    changedBy?: string,
    changedByDisplayName?: string
  ): Promise<UserDepartment> {
    await this.assertRealUser(userId);
    const existing = await this.userDeptRepo.findOneBy({ userId });
    const saved = await this.userDeptRepo.save({ userId, department, ...(position !== undefined ? { position } : {}) });
    if (changedBy) {
      await this.audit.record({
        targetUserId: userId,
        field: "department",
        oldValue: existing?.department,
        newValue: department,
        changedBy,
        changedByDisplayName,
      });
      if (position !== undefined) {
        await this.audit.record({
          targetUserId: userId,
          field: "position",
          oldValue: existing?.position,
          newValue: position,
          changedBy,
          changedByDisplayName,
        });
      }
    }
    return saved;
  }

  getUserDepartment(userId: string): Promise<UserDepartment | null> {
    return this.userDeptRepo.findOneBy({ userId });
  }

  // Bulk read for aggregation (Executive Dashboard) — cheap at this app's
  // scale (a handful of departments), avoids N+1 lookups per enrollment row.
  listAllUserDepartments(): Promise<UserDepartment[]> {
    return this.userDeptRepo.find();
  }

  // Reverse lookup for "Assign Courses" (Section 4 Manager Workflow) — real
  // department membership, same table admin-populates via "กำหนดแผนกพนักงาน".
  async listUsersInDepartment(department: Department): Promise<string[]> {
    const rows = await this.userDeptRepo.findBy({ department });
    return rows.map((r) => r.userId);
  }

  // Same reverse-lookup pattern as listUsersInDepartment, for Workflow 22's
  // "Position" targeting dimension — UserDepartment.position is free-text
  // (drawn from role-tier.entity.ts's reference list, but not FK-enforced),
  // so this is an exact string match, same as the department lookup above.
  async listUsersByPosition(position: string): Promise<string[]> {
    const rows = await this.userDeptRepo.findBy({ position });
    return rows.map((r) => r.userId);
  }

  async getMandatoryCourseIds(department: Department): Promise<string[]> {
    const rules = await this.ruleRepo.findBy({ department });
    return rules.map((r) => r.courseId);
  }

  // Admin-authored rules (Section 1-3 of the "ตั้งกฎบังคับเรียน" plan).
  createLearningRule(dto: Partial<MandatoryLearningRule>): Promise<MandatoryLearningRule> {
    return this.learningRuleRepo.save(this.learningRuleRepo.create(dto));
  }

  listLearningRules(): Promise<MandatoryLearningRule[]> {
    return this.learningRuleRepo.find({ order: { createdAt: "DESC" } });
  }

  // Only non-draft rules with no department targeting (applies to everyone)
  // or an explicit match count — matches EnrollmentsService's existing
  // department-only sync semantics, just from a second, richer source.
  async getRuleCourseTargets(department: Department): Promise<RuleCourseTarget[]> {
    const rules = await this.learningRuleRepo.find({ where: { isDraft: false } });
    const targets: RuleCourseTarget[] = [];
    for (const rule of rules) {
      if (rule.departments?.length && !rule.departments.includes(department)) continue;
      for (const courseId of rule.courseIds) {
        targets.push({ courseId, deadlineDays: rule.deadlineDays });
      }
    }
    return targets;
  }

  // Same department-matching semantics as getRuleCourseTargets, but returns
  // the full rule rows (not just courseId/deadlineDays) — needed by the
  // Notifications workflow to read notifyManagerOnOverdue/reminderDaysBefore.
  async getApplicableRules(department: Department): Promise<MandatoryLearningRule[]> {
    const rules = await this.learningRuleRepo.find({ where: { isDraft: false } });
    return rules.filter((r) => !r.departments?.length || r.departments.includes(department));
  }
}
