/**
 * Loads the HR roster into staff_roster (idempotent upsert by empId).
 *
 * Input: JSON array exported from Netka_Staff_Merged_2026 (current-month rows
 * only), each item:
 *   { empId, nameTh, nameEn, nickname, department, section, position,
 *     supervisorEn, supervisorConfirmed }
 *
 * What it does NOT do: touch Keycloak, user_department, user_org_units or
 * team_membership — those are filled per person at first login by
 * StaffRosterService. Re-running keeps email/claimedUserId/claimedAt already
 * learned from logins.
 *
 * Usage (dry run is the default — prints the plan, writes nothing):
 *   cd backend
 *   npx ts-node src/org-structure/load-staff-roster.script.ts roster.json
 *   npx ts-node src/org-structure/load-staff-roster.script.ts roster.json --apply
 */
import * as fs from "fs";
import { Client } from "pg";
import { normalizePersonName, resolveDepartment, resolveOrgUnitId } from "./staff-roster.logic";

const PG_CONFIG = {
  host: process.env.PG_HOST || "localhost",
  port: Number(process.env.PG_PORT) || 5432,
  user: process.env.PG_USER || "lms",
  password: process.env.PG_PASSWORD || "lms_pw",
  database: process.env.PG_DATABASE || "lms_reporting",
};

interface RosterInput {
  empId: string;
  nameTh?: string;
  nameEn: string;
  nickname?: string;
  department?: string;
  section?: string;
  position?: string;
  supervisorEn?: string;
  supervisorConfirmed?: boolean;
}

export interface RosterRow {
  empId: string;
  nameEn: string;
  nameTh?: string;
  nickname?: string;
  department?: string;
  section?: string;
  position?: string;
  orgUnitId?: string;
  supervisorEmpId?: string;
  supervisorNameEn?: string;
  supervisorConfirmed: boolean;
}

// Roster sources prefix English names with Mr./Mrs./Ms./Miss; the system shows plain names.
export function stripHonorific(name: string): string {
  return name.replace(/^\s*(Mr|Mrs|Ms|Miss)\.?\s+/i, "").trim();
}

// Pure so it can be tested: resolves org unit and the supervisor's empId.
export function buildRosterRows(input: RosterInput[]): { rows: RosterRow[]; warnings: string[] } {
  const warnings: string[] = [];
  // The supervisor column mixes Thai and English spellings of the same
  // person, so index every person under both names.
  const byName = new Map<string, RosterInput>();
  for (const p of input) {
    for (const n of [p.nameEn, p.nameTh]) {
      const key = normalizePersonName(n);
      if (key && !byName.has(key)) byName.set(key, p);
    }
  }
  const seen = new Set<string>();
  const rows: RosterRow[] = [];
  for (const p of input) {
    if (!p.empId || !p.nameEn) {
      warnings.push(`ข้ามแถวที่ไม่มีรหัสพนักงานหรือชื่อ: ${p.nameEn || p.empId || "(ว่าง)"}`);
      continue;
    }
    if (seen.has(p.empId)) {
      warnings.push(`รหัสพนักงานซ้ำ ข้ามแถวหลัง: ${p.empId}`);
      continue;
    }
    seen.add(p.empId);
    const supervisor = p.supervisorEn ? byName.get(normalizePersonName(p.supervisorEn)) : undefined;
    const confirmed = !!p.supervisorConfirmed && !!supervisor;
    if (p.supervisorConfirmed && !supervisor) {
      warnings.push(`${p.nameEn}: หัวหน้าที่ยืนยัน "${p.supervisorEn}" ไม่อยู่ในรายชื่อ ผูกหัวหน้าไม่ได้`);
    }
    const orgUnitId = resolveOrgUnitId(p.department, p.section);
    if (!resolveDepartment(p.department)) warnings.push(`${p.nameEn}: ฝ่าย "${p.department ?? ""}" ไม่ตรงกับฝ่ายในระบบ จะรอแอดมิน`);
    rows.push({
      empId: p.empId,
      nameEn: stripHonorific(p.nameEn),
      nameTh: p.nameTh || undefined,
      nickname: p.nickname || undefined,
      department: p.department || undefined,
      section: p.section || undefined,
      position: p.position || undefined,
      orgUnitId,
      supervisorEmpId: supervisor?.empId,
      supervisorNameEn: p.supervisorEn ? stripHonorific(p.supervisorEn) : undefined,
      supervisorConfirmed: confirmed,
    });
  }
  return { rows, warnings };
}

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file) throw new Error("usage: load-staff-roster.script.ts <roster.json> [--apply]");
  const apply = flag === "--apply";
  const input = JSON.parse(fs.readFileSync(file, "utf-8")) as RosterInput[];
  const { rows, warnings } = buildRosterRows(input);

  console.log(`รายชื่อ ${rows.length} คน | ผูกหัวหน้าได้ ${rows.filter((r) => r.supervisorConfirmed).length} คน | ฝ่ายไม่ตรงระบบ ${rows.filter((r) => !resolveDepartment(r.department)).length} คน`);
  for (const w of warnings) console.log(`  ! ${w}`);
  if (!apply) {
    console.log("dry run: ไม่ได้เขียนอะไร (เพิ่ม --apply เพื่อบันทึก)");
    return;
  }

  const pg = new Client(PG_CONFIG);
  await pg.connect();
  try {
    await pg.query("BEGIN");
    for (const r of rows) {
      await pg.query(
        `INSERT INTO staff_roster ("empId","nameEn","nameTh","nickname","department","section","position","orgUnitId","supervisorEmpId","supervisorNameEn","supervisorConfirmed")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT ("empId") DO UPDATE SET
           "nameEn"=EXCLUDED."nameEn","nameTh"=EXCLUDED."nameTh","nickname"=EXCLUDED."nickname",
           "department"=EXCLUDED."department","section"=EXCLUDED."section","position"=EXCLUDED."position",
           "orgUnitId"=EXCLUDED."orgUnitId","supervisorEmpId"=EXCLUDED."supervisorEmpId",
           "supervisorNameEn"=EXCLUDED."supervisorNameEn","supervisorConfirmed"=EXCLUDED."supervisorConfirmed"`,
        [r.empId, r.nameEn, r.nameTh, r.nickname, r.department, r.section, r.position, r.orgUnitId, r.supervisorEmpId, r.supervisorNameEn, r.supervisorConfirmed]
      );
    }
    await pg.query("COMMIT");
    console.log(`บันทึก ${rows.length} แถวแล้ว`);
  } catch (err) {
    await pg.query("ROLLBACK");
    throw err;
  } finally {
    await pg.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
