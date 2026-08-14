import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Product } from "./product.entity";
import { SourceDocument } from "./source-document.entity";
import { CourseSourceLink } from "./course-source-link.entity";
import { ProductTrainingRequirement } from "./product-training-requirement.entity";
import { LibraryService } from "./library.service";
import { LibraryController } from "./library.controller";
import { DepartmentModule } from "../department/department.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([Product, SourceDocument, CourseSourceLink, ProductTrainingRequirement]),
    DepartmentModule,
  ],
  controllers: [LibraryController],
  providers: [LibraryService],
  exports: [LibraryService],
})
export class LibraryModule {}
