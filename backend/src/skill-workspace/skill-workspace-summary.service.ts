import { Injectable } from "@nestjs/common";
import ExcelJS = require("exceljs");
import { KeycloakAdminClient, KeycloakUser, displayName } from "../common/keycloak/keycloak-admin.client";
import { EXCLUDED_ANALYTICS_USER_IDS } from "../common/excluded-analytics-users";
import { SkillWorkspaceService } from "./skill-workspace.service";
import { SkillLayer } from "./skill-score-policy";
import { SkillEvidenceSourceService } from "./skill-evidence-source.service";

export type SummaryStatus = "ok" | "no_department" | "no_policy";

export interface SkillSummaryRow {
  userId: string;
  name: string;
  email?: string;
  department: string | null;
  position: string | null;
  status: SummaryStatus;
  reason?: string;
  ready: boolean | null;
  // ทักษะในโปรไฟล์ (Core + แผนก + ตำแหน่ง + หัวหน้างาน) ที่ถึงเป้า / ทั้งหมด
  atTarget: number;
  profileSize: number;
  avgLevel: number | null;
  managerAssessed: boolean;
  evidenceCount: number;
  mustHaveMissing: string[];
  // ทักษะในโปรไฟล์ (มีเป้าหมาย) ที่ยังไม่ถึงเป้า
  missingSkills: string[];
  skills: { skillName: string; layer: SkillLayer | null; level: number; targetLevel: number | null; passed: boolean; basis: string }[];
}

export interface SkillSummaryResponse {
  generatedAt: string;
  totals: { employees: number; ok: number; noDepartment: number; noPolicy: number; ready: number };
  departmentsWithoutPolicy: string[];
  rows: SkillSummaryRow[];
}

const STATUS_LABEL: Record<SummaryStatus, string> = {
  ok: "ดูผลได้",
  no_department: "ยังไม่มีแผนก",
  no_policy: "แผนกยังไม่มีนโยบาย",
};

const CONCURRENCY = 6;

// แอดมิน: ผลทักษะของพนักงานทุกคนในตารางเดียว (/admin/skill-workspace แท็บแรก)
// ใช้ getWorkspace ตัวเดียวกับหน้ารายบุคคล ไม่คำนวณระดับซ้ำที่นี่ — คนที่ยังไม่มี
// แผนก/แผนกไม่มีนโยบาย แสดงเหตุผลแทนระดับ เพื่อให้แอดมินรู้ว่าต้องแก้ข้อมูลตรงไหน
@Injectable()
export class SkillWorkspaceSummaryService {
  constructor(
    private readonly workspace: SkillWorkspaceService,
    private readonly keycloakAdmin: KeycloakAdminClient,
    private readonly evidenceSources?: SkillEvidenceSourceService
  ) {}

  async summary(): Promise<SkillSummaryResponse> {
    const users = (await this.keycloakAdmin.listAllUsers()).filter(
      (u) => u.enabled !== false && !EXCLUDED_ANALYTICS_USER_IDS.has(u.id)
    );
    const rows: SkillSummaryRow[] = [];
    for (let i = 0; i < users.length; i += CONCURRENCY) {
      rows.push(...(await Promise.all(users.slice(i, i + CONCURRENCY).map((u) => this.rowFor(u)))));
    }
    rows.sort((a, b) => (a.department ?? "~").localeCompare(b.department ?? "~") || a.name.localeCompare(b.name));
    const departmentsWithoutPolicy = [...new Set(rows.filter((r) => r.status === "no_policy").map((r) => r.department as string))].sort();
    return {
      generatedAt: new Date().toISOString(),
      totals: {
        employees: rows.length,
        ok: rows.filter((r) => r.status === "ok").length,
        noDepartment: rows.filter((r) => r.status === "no_department").length,
        noPolicy: rows.filter((r) => r.status === "no_policy").length,
        ready: rows.filter((r) => r.ready === true).length,
      },
      departmentsWithoutPolicy,
      rows,
    };
  }

  private async rowFor(u: KeycloakUser): Promise<SkillSummaryRow> {
    const ws = await this.workspace.getWorkspace(u.id);
    const base = {
      userId: u.id,
      name: displayName(u),
      email: u.email,
      department: ws.department,
      position: ws.position,
      evidenceCount: ws.evidence.length,
    };
    if (ws.verificationStatus !== "POLICY_APPLIED" || !ws.scores) {
      return {
        ...base,
        status: ws.department ? "no_policy" : "no_department",
        reason: ws.unavailableReason,
        ready: null,
        atTarget: 0,
        profileSize: 0,
        avgLevel: null,
        managerAssessed: false,
        mustHaveMissing: [],
        missingSkills: [],
        skills: [],
      };
    }
    const profile = ws.scores.skills.filter((s) => s.layer !== null);
    return {
      ...base,
      status: "ok",
      ready: ws.scores.ready,
      atTarget: profile.filter((s) => s.passed).length,
      profileSize: profile.length,
      avgLevel: profile.length ? Math.round((profile.reduce((sum, s) => sum + s.level, 0) / profile.length) * 10) / 10 : null,
      managerAssessed: ws.scores.skills.some((s) => s.basis === "manager"),
      mustHaveMissing: ws.scores.mustHaveMissing,
      missingSkills: profile.filter((s) => s.targetLevel !== null && !s.passed).map((s) => s.skillName),
      skills: ws.scores.skills.map((s) => ({
        skillName: s.skillName,
        layer: s.layer,
        level: s.level,
        targetLevel: s.targetLevel,
        passed: s.passed,
        basis: s.basis,
      })),
    };
  }

  async buildWorkbook(): Promise<ExcelJS.Workbook> {
    const data = await this.summary();
    const wb = new ExcelJS.Workbook();
    wb.created = new Date(data.generatedAt);

    const people = wb.addWorksheet("สรุปรายคน");
    people.columns = [
      { header: "ชื่อพนักงาน", key: "name", width: 28 },
      { header: "อีเมล", key: "email", width: 30 },
      { header: "แผนก", key: "department", width: 22 },
      { header: "ตำแหน่ง", key: "position", width: 20 },
      { header: "สถานะ", key: "status", width: 20 },
      { header: "ถึงเป้า", key: "atTarget", width: 10 },
      { header: "ทักษะทั้งหมด", key: "profileSize", width: 12 },
      { header: "ระดับเฉลี่ย", key: "avgLevel", width: 11 },
      { header: "หัวหน้าประเมินแล้ว", key: "managerAssessed", width: 16 },
      { header: "ทักษะที่ยังขาด (ยังไม่ถึงเป้า)", key: "missing", width: 60 },
    ];
    for (const r of data.rows) {
      people.addRow({
        name: r.name,
        email: r.email ?? "",
        department: r.department ?? "",
        position: r.position ?? "",
        status: STATUS_LABEL[r.status],
        atTarget: r.status === "ok" ? r.atTarget : "",
        profileSize: r.status === "ok" ? r.profileSize : "",
        avgLevel: r.avgLevel ?? "",
        managerAssessed: r.status === "ok" ? (r.managerAssessed ? "ใช่" : "ยังไม่") : "",
        missing: r.missingSkills.join(", "),
      });
    }

    const skills = wb.addWorksheet("ระดับรายทักษะ");
    skills.columns = [
      { header: "ชื่อพนักงาน", key: "name", width: 28 },
      { header: "แผนก", key: "department", width: 22 },
      { header: "ทักษะ", key: "skill", width: 40 },
      { header: "ระดับ", key: "level", width: 8 },
      { header: "เป้าหมาย", key: "target", width: 10 },
      { header: "ถึงเป้า", key: "passed", width: 9 },
      { header: "ที่มาของระดับ", key: "basis", width: 16 },
    ];
    const BASIS: Record<string, string> = { manager: "หัวหน้าประเมิน", learning: "ผลการเรียน", none: "ยังไม่มีหลักฐาน" };
    for (const r of data.rows) {
      for (const s of r.skills) {
        skills.addRow({
          name: r.name,
          department: r.department ?? "",
          skill: s.skillName,
          level: `L${s.level}`,
          target: s.targetLevel === null ? "" : `L${s.targetLevel}`,
          passed: s.targetLevel === null ? "" : s.passed ? "ใช่" : "ยังไม่",
          basis: BASIS[s.basis] ?? s.basis,
        });
      }
    }
    const learned = wb.addWorksheet("คอร์สที่เรียน");
    learned.columns = [
      { header: "ชื่อพนักงาน", key: "name", width: 28 },
      { header: "แผนก", key: "department", width: 22 },
      { header: "คอร์ส", key: "course", width: 45 },
      { header: "สถานะ", key: "status", width: 14 },
      { header: "ทักษะที่ได้เมื่อเรียนผ่าน", key: "skills", width: 70 },
    ];
    const COURSE_STATUS: Record<string, string> = { passed: "เรียนผ่าน", "in-progress": "กำลังเรียน", overdue: "เกินกำหนด" };
    if (this.evidenceSources) {
      for (let i = 0; i < data.rows.length; i += CONCURRENCY) {
        const batch = data.rows.slice(i, i + CONCURRENCY);
        const results = await Promise.all(batch.map((r) => this.evidenceSources!.learnedCourses(r.userId)));
        batch.forEach((r, j) => {
          for (const c of results[j]) {
            learned.addRow({
              name: r.name,
              department: r.department ?? "",
              course: c.title,
              status: COURSE_STATUS[c.status] ?? c.status,
              skills: c.skills.map((g) => g.skillName).join(", "),
            });
          }
        });
      }
    }
    for (const ws of [people, skills, learned]) {
      ws.getRow(1).font = { bold: true };
      ws.views = [{ state: "frozen", ySplit: 1 }];
    }
    return wb;
  }
}
