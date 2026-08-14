import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from "@nestjs/common";
import { IsArray, IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { LibraryService } from "./library.service";
import { DocumentCategory } from "./source-document.entity";
import { SourceLinkType } from "./course-source-link.entity";
import { Department, DEPARTMENTS } from "../department/user-department.entity";
import { Roles } from "../auth/roles.guard";

class CreateRequirementDto {
  @IsString() @IsNotEmpty() productId: string;
  @IsOptional() @IsIn(DEPARTMENTS) department?: Department;
  @IsOptional() @IsString() position?: string;
  @IsOptional() @IsBoolean() isMandatory?: boolean;
  @IsOptional() @IsString() reason?: string;
}

class UpdateRequirementDto {
  @IsOptional() @IsIn(DEPARTMENTS) department?: Department;
  @IsOptional() @IsString() position?: string;
  @IsOptional() @IsBoolean() isMandatory?: boolean;
  @IsOptional() @IsString() reason?: string;
}

const DOCUMENT_CATEGORIES = [
  "Manual", "InstallationGuide", "ReleaseNote", "Slide", "Datasheet",
  "Troubleshooting", "Certification", "Exam", "UAT", "LegalReference",
  "API", "Methodology", "SaaS", "Prerequisite", "Other",
];

class UpsertProductDto {
  @IsString() @IsNotEmpty() productId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsIn(["active", "deprecated"]) status?: "active" | "deprecated";
}

class CreateDocumentDto {
  @IsString() @IsNotEmpty() productId: string;
  @IsIn(DOCUMENT_CATEGORIES) category: DocumentCategory;
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsNotEmpty() fileName: string;
  @IsOptional() @IsString() version?: string;
  @IsOptional() @IsIn(["TH", "EN", "TH+EN"]) language?: "TH" | "EN" | "TH+EN";
  @IsOptional() @IsString() fileType?: string;
  @IsOptional() fileSizeBytes?: number;
  @IsOptional() @IsString() sourcePath?: string;
  @IsOptional() @IsString() storageKey?: string;
  @IsOptional() @IsBoolean() isLatestVersion?: boolean;
  @IsOptional() @IsString() supersededBySourceDocumentId?: string;
  @IsOptional() @IsBoolean() containsSensitiveData?: boolean;
  @IsOptional() @IsString() sensitiveDataNote?: string;
}

class UpdateDocumentDto {
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsIn(DOCUMENT_CATEGORIES) category?: DocumentCategory;
  @IsOptional() @IsString() version?: string;
  @IsOptional() @IsIn(["cataloged", "uploaded", "archived"]) status?: "cataloged" | "uploaded" | "archived";
  @IsOptional() @IsBoolean() isLatestVersion?: boolean;
  @IsOptional() @IsString() supersededBySourceDocumentId?: string;
  @IsOptional() @IsBoolean() containsSensitiveData?: boolean;
  @IsOptional() @IsString() sensitiveDataNote?: string;
  @IsOptional() @IsString() storageKey?: string;
}

class BulkCreateDocumentsDto {
  @IsArray()
  documents: CreateDocumentDto[];
}

class CreateLinkDto {
  @IsString() @IsNotEmpty() sourceDocumentId: string;
  @IsString() @IsNotEmpty() courseId: string;
  @IsOptional() @IsString() chapterId?: string;
  @IsOptional() @IsString() lessonId?: string;
  @IsOptional() @IsString() contentFileId?: string;
  @IsOptional() @IsIn(["primary_reference", "supplementary", "quiz_source", "template"]) linkType?: SourceLinkType;
  @IsOptional() @IsString() notes?: string;
}

// Internal course-authoring tool — the raw-material library staff draw on
// when building real Moodle courses (see D:\LMS\lesson), plus traceability
// back from published course content to whichever source file it came
// from. Not learner-facing, so every route is admin-only.
@Controller("library")
@Roles("admin")
export class LibraryController {
  constructor(private readonly service: LibraryService) {}

  @Get("products")
  listProducts() {
    return this.service.listProducts();
  }

  @Post("products")
  upsertProduct(@Body() dto: UpsertProductDto) {
    return this.service.upsertProduct(dto);
  }

  @Get("documents")
  listDocuments(
    @Query("productId") productId?: string,
    @Query("category") category?: DocumentCategory,
    @Query("q") q?: string
  ) {
    return this.service.listDocuments({ productId, category, q });
  }

  @Get("documents/:id")
  getDocument(@Param("id") id: string) {
    return this.service.getDocument(id);
  }

  @Post("documents")
  createDocument(@Body() dto: CreateDocumentDto, @Req() req: any) {
    return this.service.createDocument({ ...dto, addedBy: req.user?.sub });
  }

  @Post("documents/bulk")
  bulkCreateDocuments(@Body() dto: BulkCreateDocumentsDto, @Req() req: any) {
    return this.service.bulkCreateDocuments(dto.documents.map((d) => ({ ...d, addedBy: req.user?.sub })));
  }

  @Patch("documents/:id")
  updateDocument(@Param("id") id: string, @Body() dto: UpdateDocumentDto) {
    return this.service.updateDocument(id, dto);
  }

  @Delete("documents/:id")
  async deleteDocument(@Param("id") id: string) {
    await this.service.deleteDocument(id);
    return { sourceDocumentId: id, deleted: true };
  }

  @Post("course-links")
  linkToCourse(@Body() dto: CreateLinkDto) {
    return this.service.linkToCourse(dto);
  }

  @Get("course-links/by-course/:courseId")
  listLinksForCourse(@Param("courseId") courseId: string) {
    return this.service.listLinksForCourse(courseId);
  }

  @Get("course-links/by-document/:sourceDocumentId")
  listLinksForDocument(@Param("sourceDocumentId") sourceDocumentId: string) {
    return this.service.listLinksForDocument(sourceDocumentId);
  }

  @Delete("course-links/:id")
  async deleteLink(@Param("id") id: string) {
    await this.service.deleteLink(id);
    return { linkId: id, deleted: true };
  }

  // --- "ใครต้องเรียนอะไร" ---

  @Get("requirements/by-product/:productId")
  listRequirements(@Param("productId") productId: string) {
    return this.service.listRequirementsForProduct(productId);
  }

  @Post("requirements")
  createRequirement(@Body() dto: CreateRequirementDto, @Req() req: any) {
    return this.service.createRequirement({ ...dto, addedBy: req.user?.sub });
  }

  @Patch("requirements/:id")
  updateRequirement(@Param("id") id: string, @Body() dto: UpdateRequirementDto) {
    return this.service.updateRequirement(id, dto);
  }

  @Delete("requirements/:id")
  async deleteRequirement(@Param("id") id: string) {
    await this.service.deleteRequirement(id);
    return { requirementId: id, deleted: true };
  }

  @Get("requirements/who-must-learn/:productId")
  whoMustLearn(@Param("productId") productId: string) {
    return this.service.whoMustLearn(productId);
  }
}
