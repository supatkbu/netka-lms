import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { UserDepartment } from "./user-department.entity";
import { MandatoryCourseRule } from "./mandatory-course-rule.entity";
import { MandatoryLearningRule } from "./mandatory-learning-rule.entity";
import { DepartmentService } from "./department.service";
import { DepartmentController } from "./department.controller";
import { MandatoryLearningRuleController } from "./mandatory-learning-rule.controller";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { AuditModule } from "../audit/audit.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([UserDepartment, MandatoryCourseRule, MandatoryLearningRule]),
    KeycloakAdminModule,
    AuditModule,
  ],
  controllers: [DepartmentController, MandatoryLearningRuleController],
  providers: [DepartmentService],
  exports: [DepartmentService],
})
export class DepartmentModule {}
