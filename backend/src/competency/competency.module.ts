import { BadRequestException, Body, Controller, Get, Injectable, Module, OnModuleInit, Param, Patch, Post } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { CompetencyCategory, CompetencySkill } from "./competency-skill.entity";
import { Competency, CompetencyStatus } from "./competency.entity";
import { Roles } from "../auth/roles.guard";
import { assertSkillSemantic, isKpiSemanticSkill } from "./skill-semantics";

const CATEGORIES: CompetencyCategory[] = [
  "Product Knowledge", "Technical Skill", "Project & Delivery", "Sales & Presales",
  "Communication", "Customer & Support", "Management & Leadership", "Learning & KM",
];

// Seeded once on first boot if the table is empty — the admin "แท็กทักษะ"
// step's own reference table, not sample/demo data for a specific course.
const SEED: Record<CompetencyCategory, string[]> = {
  // "NLG" already means NetkaView Logger (established throughout this
  // project — NDPP/NLG/NSDX are the three real product codes), so listing
  // "NetkaView Logger" separately here would just be the same product twice.
  "Product Knowledge": ["NDPP", "NLG", "NSDX", "EnXus", "EnTrust", "SMS", "Entelligence", "N-AIOps"],
  "Technical Skill": ["Network", "Server", "Linux", "Database", "API", "Cybersecurity", "Docker", "Git"],
  "Project & Delivery": ["Requirement", "Scope", "Timeline", "UAT", "Risk", "Handover"],
  "Sales & Presales": ["Consultative Selling", "Demo", "Proposal", "TOR/RFP", "Negotiation"],
  "Communication": ["Email", "Meeting Summary", "Cross-team", "Escalation"],
  "Customer & Support": ["Incident", "SLA", "RCA", "Ticket", "User Training"],
  "Management & Leadership": ["Planning", "Coaching", "Retention"],
  "Learning & KM": ["Course Design", "Quiz", "Skill Matrix", "Learning Path", "KB"],
};

class CreateCompetencyDto {
  @IsString() @IsNotEmpty() name: string;
  @IsOptional() @IsString() description?: string;
}

class UpdateCompetencyDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsIn(["active", "archived"]) status?: CompetencyStatus;
}

class AddSkillDto {
  @IsString() @IsNotEmpty() competencyId: string;
  @IsString() @IsNotEmpty() name: string;
}

export interface CompetencySkillWithCompetencyName extends CompetencySkill {
  competencyName?: string;
}

@Injectable()
export class CompetencyService implements OnModuleInit {
  constructor(
    @InjectRepository(CompetencySkill) private repo: Repository<CompetencySkill>,
    @InjectRepository(Competency) private competencyRepo: Repository<Competency>
  ) {}

  // Workflow 20 migration phase 1 (already run, kept as a harmless no-op
  // safety net): seeds the `competencies` table with the original 8 category
  // names if missing, and seeds CompetencySkill itself on a genuinely empty
  // table. Both idempotent — safe to run on every boot.
  async onModuleInit() {
    const existingCompetencies = await this.competencyRepo.find();
    const byName = new Map(existingCompetencies.map((c) => [c.name, c]));
    for (const category of CATEGORIES) {
      if (!byName.has(category)) {
        const saved = await this.competencyRepo.save(this.competencyRepo.create({ name: category }));
        byName.set(category, saved);
      }
    }

    const skillCount = await this.repo.count();
    if (skillCount === 0) {
      const rows = Object.entries(SEED).flatMap(([category, names]) =>
        names.map((name) => this.repo.create({ competencyId: byName.get(category)!.competencyId, name }))
      );
      await this.repo.save(rows);
    }
  }

  listCompetencies(): Promise<Competency[]> {
    return this.competencyRepo.find({ order: { name: "ASC" } });
  }

  createCompetency(name: string, description?: string): Promise<Competency> {
    return this.competencyRepo.save(this.competencyRepo.create({ name, description }));
  }

  async updateCompetency(competencyId: string, dto: UpdateCompetencyDto): Promise<Competency> {
    const competency = await this.competencyRepo.findOneBy({ competencyId });
    if (!competency) throw new BadRequestException("ไม่พบ Competency นี้");
    Object.assign(competency, dto);
    return this.competencyRepo.save(competency);
  }

  async list(): Promise<CompetencySkillWithCompetencyName[]> {
    const [skills, competencies] = await Promise.all([
      this.repo.find({ order: { name: "ASC" } }),
      this.competencyRepo.find(),
    ]);
    const nameById = new Map(competencies.map((c) => [c.competencyId, c.name]));
    return skills
      // Quarantine legacy KPI-as-skill rows without deleting production data.
      // A controlled backfill can archive/remap them after AG05/AG02 review.
      .filter((s) => !isKpiSemanticSkill(s.name))
      .map((s) => ({ ...s, competencyName: nameById.get(s.competencyId) }))
      .sort((a, b) => (a.competencyName ?? "").localeCompare(b.competencyName ?? "") || a.name.localeCompare(b.name));
  }

  async addSkill(competencyId: string, name: string): Promise<CompetencySkill> {
    assertSkillSemantic(name);
    const competency = await this.competencyRepo.findOneBy({ competencyId });
    if (!competency) throw new BadRequestException("ไม่พบ Competency นี้");
    return this.repo.save(this.repo.create({ competencyId, name }));
  }
}

// GET   /competencies         — Workflow 20 step 1: Competency Framework's
//                                top-level groups, now admin-manageable
// POST  /competencies         — admin creates a new Competency
// PATCH /competencies/:id     — admin renames/archives a Competency
@Controller("competencies")
export class CompetencyGroupController {
  constructor(private readonly service: CompetencyService) {}

  @Get()
  list() {
    return this.service.listCompetencies();
  }

  @Post()
  @Roles("admin")
  create(@Body() dto: CreateCompetencyDto) {
    return this.service.createCompetency(dto.name, dto.description);
  }

  @Patch(":id")
  @Roles("admin")
  update(@Param("id") id: string, @Body() dto: UpdateCompetencyDto) {
    return this.service.updateCompetency(id, dto);
  }
}

// GET  /competency-skills — the "แท็กทักษะ" step's reference table, every
//                           skill with its competencyName joined in
// POST /competency-skills — admin adds a new skill under an existing Competency
@Controller("competency-skills")
export class CompetencyController {
  constructor(private readonly service: CompetencyService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Post()
  @Roles("admin")
  add(@Body() dto: AddSkillDto) {
    return this.service.addSkill(dto.competencyId, dto.name);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([CompetencySkill, Competency])],
  controllers: [CompetencyGroupController, CompetencyController],
  providers: [CompetencyService],
})
export class CompetencyModule {}
