import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Product } from "./product.entity";
import { DocumentCategory, SourceDocument } from "./source-document.entity";
import { CourseSourceLink } from "./course-source-link.entity";
import { ProductTrainingRequirement } from "./product-training-requirement.entity";
import { DepartmentService } from "../department/department.service";
import { Department } from "../department/user-department.entity";

export interface ProductLearnerGroup {
  department?: Department;
  position?: string;
  isMandatory: boolean;
  reason?: string;
  requirementId: string;
  headcount: number; // real people in user_department currently matching this department (+ position, if set)
}

export interface WhoMustLearnReport {
  productId: string;
  productName: string;
  groups: ProductLearnerGroup[];
  totalHeadcount: number; // distinct people covered across all groups for this product
}

@Injectable()
export class LibraryService {
  constructor(
    @InjectRepository(Product) private productRepo: Repository<Product>,
    @InjectRepository(SourceDocument) private docRepo: Repository<SourceDocument>,
    @InjectRepository(CourseSourceLink) private linkRepo: Repository<CourseSourceLink>,
    @InjectRepository(ProductTrainingRequirement) private requirementRepo: Repository<ProductTrainingRequirement>,
    private departments: DepartmentService
  ) {}

  // --- Products ---

  listProducts(): Promise<Product[]> {
    return this.productRepo.find({ order: { productId: "ASC" } });
  }

  upsertProduct(dto: Partial<Product> & { productId: string }): Promise<Product> {
    return this.productRepo.save(this.productRepo.create(dto));
  }

  // --- Source documents (the raw-material library) ---

  async listDocuments(filter: { productId?: string; category?: DocumentCategory; q?: string }): Promise<SourceDocument[]> {
    const qb = this.docRepo.createQueryBuilder("d").orderBy("d.productId", "ASC").addOrderBy("d.title", "ASC");
    if (filter.productId) qb.andWhere("d.productId = :productId", { productId: filter.productId });
    if (filter.category) qb.andWhere("d.category = :category", { category: filter.category });
    if (filter.q) qb.andWhere("(d.title ILIKE :q OR d.fileName ILIKE :q)", { q: `%${filter.q}%` });
    return qb.getMany();
  }

  async getDocument(sourceDocumentId: string): Promise<SourceDocument> {
    const doc = await this.docRepo.findOneBy({ sourceDocumentId });
    if (!doc) throw new NotFoundException("ไม่พบเอกสารนี้ในคลัง");
    return doc;
  }

  createDocument(dto: Partial<SourceDocument>): Promise<SourceDocument> {
    return this.docRepo.save(this.docRepo.create(dto));
  }

  async updateDocument(sourceDocumentId: string, dto: Partial<SourceDocument>): Promise<SourceDocument> {
    await this.docRepo.update(sourceDocumentId, dto);
    return this.getDocument(sourceDocumentId);
  }

  async deleteDocument(sourceDocumentId: string): Promise<void> {
    await this.docRepo.delete({ sourceDocumentId });
  }

  // Bulk insert for the initial import from D:\LMS\lesson (or any future
  // re-scan) — same "cheap at this app's scale" bulk-write convention as
  // DepartmentService.listAllUserDepartments' bulk read.
  async bulkCreateDocuments(rows: Partial<SourceDocument>[]): Promise<number> {
    if (rows.length === 0) return 0;
    const entities = rows.map((r) => this.docRepo.create(r));
    await this.docRepo.save(entities);
    return entities.length;
  }

  // --- Course <-> source document traceability ---

  linkToCourse(dto: Partial<CourseSourceLink> & { sourceDocumentId: string; courseId: string }): Promise<CourseSourceLink> {
    return this.linkRepo.save(this.linkRepo.create(dto));
  }

  listLinksForCourse(courseId: string): Promise<CourseSourceLink[]> {
    return this.linkRepo.find({ where: { courseId }, order: { createdAt: "ASC" } });
  }

  listLinksForDocument(sourceDocumentId: string): Promise<CourseSourceLink[]> {
    return this.linkRepo.find({ where: { sourceDocumentId }, order: { createdAt: "ASC" } });
  }

  async deleteLink(linkId: string): Promise<void> {
    await this.linkRepo.delete({ linkId });
  }

  // --- "ใครต้องเรียนอะไร" — product training requirements ---

  listRequirementsForProduct(productId: string): Promise<ProductTrainingRequirement[]> {
    return this.requirementRepo.find({ where: { productId }, order: { createdAt: "ASC" } });
  }

  createRequirement(dto: Partial<ProductTrainingRequirement> & { productId: string }): Promise<ProductTrainingRequirement> {
    return this.requirementRepo.save(this.requirementRepo.create(dto));
  }

  async updateRequirement(requirementId: string, dto: Partial<ProductTrainingRequirement>): Promise<ProductTrainingRequirement> {
    await this.requirementRepo.update(requirementId, dto);
    const row = await this.requirementRepo.findOneBy({ requirementId });
    if (!row) throw new NotFoundException("ไม่พบเงื่อนไขการเรียนนี้");
    return row;
  }

  async deleteRequirement(requirementId: string): Promise<void> {
    await this.requirementRepo.delete({ requirementId });
  }

  // Real "who must learn X" — department/position level, cross-referenced
  // against real user_department headcounts (not just the requirement
  // rows themselves), same "show the real number, not just the rule"
  // convention as DEPARTMENT_COURSE_GAP_ANALYSIS.md's headcount table.
  async whoMustLearn(productId: string): Promise<WhoMustLearnReport> {
    const [product, requirements, allDepts] = await Promise.all([
      this.productRepo.findOneBy({ productId }),
      this.listRequirementsForProduct(productId),
      this.departments.listAllUserDepartments(),
    ]);
    if (!product) throw new NotFoundException("ไม่พบผลิตภัณฑ์นี้");

    const coveredUserIds = new Set<string>();
    const groups: ProductLearnerGroup[] = requirements.map((r) => {
      const matches = allDepts.filter((d) => {
        if (r.department && d.department !== r.department) return false;
        if (r.position && (d.position ?? "").trim().toLowerCase() !== r.position.trim().toLowerCase()) return false;
        if (!r.department && !r.position) return true; // company-wide requirement
        return true;
      });
      matches.forEach((m) => coveredUserIds.add(m.userId));
      return {
        department: r.department,
        position: r.position,
        isMandatory: r.isMandatory,
        reason: r.reason,
        requirementId: r.requirementId,
        headcount: matches.length,
      };
    });

    return {
      productId: product.productId,
      productName: product.name,
      groups,
      totalHeadcount: coveredUserIds.size,
    };
  }
}
