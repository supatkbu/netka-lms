/**
 * Real-employee import tool — prepared 2026-07-24 after clearing all
 * placeholder/test data (Keycloak test users, user_department, course_meta,
 * enrollments). Run once real HR data is ready in CSV form.
 *
 * For each CSV row this:
 *   1. Creates the Keycloak user (realm: netka-academy) with a fresh,
 *      cryptographically random temporary password (never derived from the
 *      username — see generateTemporaryPassword() in keycloak-admin.client.ts)
 *      and UPDATE_PASSWORD required action. The password is printed once to
 *      this script's own stdout so whoever runs it can relay it to the new
 *      hire; it is never written to Postgres or any other log.
 *   2. Assigns the realm role tier (employee/manager/executive/admin).
 *   3. Resolves org_unit_slug against the real org_units table (see
 *      org-unit.entity.ts — orgUnitId is the human-readable slug, e.g.
 *      "marketing", "sales-domestic") and inserts a row into user_org_units.
 *
 * Usage:
 *   cd backend
 *   npx ts-node src/org-structure/import-employees.script.ts path/to/employees.csv
 *
 * CSV columns required: username,first_name,last_name,email,org_unit_slug,position,role_level
 *   role_level must be one of: employee, manager, executive, admin
 *   org_unit_slug must be an existing org_units.orgUnitId (see
 *   03_seed_org_units.sql / SELECT "orgUnitId" FROM org_units for the list)
 *
 * Nothing here invents employee data — this file intentionally ships with no
 * bundled CSV of real names. Point it at HR's real export when ready.
 */
import { Client } from "pg";
import * as fs from "fs";
import * as readline from "readline";
import { generateTemporaryPassword } from "../common/keycloak/keycloak-admin.client";

const KEYCLOAK_BASE = process.env.KEYCLOAK_ADMIN_BASE_URL || "http://localhost:8081";
const REALM = "netka-academy";
const ADMIN_USER = process.env.KEYCLOAK_ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD = process.env.KEYCLOAK_ADMIN_PASSWORD || "";

const PG_CONFIG = {
  host: process.env.PG_HOST || "localhost",
  port: Number(process.env.PG_PORT) || 5432,
  user: process.env.PG_USER || "lms",
  password: process.env.PG_PASSWORD || "lms_pw",
  database: process.env.PG_DATABASE || "lms_reporting",
};

interface EmployeeRow {
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  org_unit_slug: string;
  position: string;
  role_level: "employee" | "manager" | "executive" | "admin";
}

async function getAdminToken(): Promise<string> {
  const res = await fetch(`${KEYCLOAK_BASE}/realms/master/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: "admin-cli",
      username: ADMIN_USER,
      password: ADMIN_PASSWORD,
      grant_type: "password",
    }),
  });
  if (!res.ok) throw new Error(`Keycloak admin token request failed (${res.status})`);
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

async function getRoleId(token: string, roleName: string): Promise<{ id: string; name: string }> {
  const res = await fetch(`${KEYCLOAK_BASE}/admin/realms/${REALM}/roles/${roleName}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Realm role "${roleName}" not found (${res.status})`);
  return res.json() as Promise<{ id: string; name: string }>;
}

async function createKeycloakUser(token: string, row: EmployeeRow): Promise<{ userId: string; temporaryPassword: string }> {
  // Cryptographically random per-account password (same generator
  // keycloak-admin.client.ts's createUser() uses) — NOT derived from the
  // username. The old `Netka-${username}-${year}!` formula here was
  // guessable by anyone who knew a username, letting an attacker log in
  // before the real employee ever did. UPDATE_PASSWORD below still forces a
  // real reset on first login regardless.
  const temporaryPassword = generateTemporaryPassword();
  const createRes = await fetch(`${KEYCLOAK_BASE}/admin/realms/${REALM}/users`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      username: row.username,
      firstName: row.first_name,
      lastName: row.last_name,
      email: row.email,
      emailVerified: false,
      enabled: true,
      requiredActions: ["UPDATE_PASSWORD"],
      credentials: [
        {
          type: "password",
          value: temporaryPassword,
          temporary: true,
        },
      ],
    }),
  });
  if (createRes.status !== 201) {
    const body = await createRes.text();
    throw new Error(`Create user "${row.username}" failed (${createRes.status}): ${body}`);
  }
  const location = createRes.headers.get("Location") || "";
  const userId = location.split("/").pop();
  if (!userId) throw new Error(`Could not read new user id for "${row.username}" from Location header`);
  return { userId, temporaryPassword };
}

async function assignRole(token: string, userId: string, roleName: string): Promise<void> {
  const role = await getRoleId(token, roleName);
  const res = await fetch(`${KEYCLOAK_BASE}/admin/realms/${REALM}/users/${userId}/role-mappings/realm`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify([role]),
  });
  if (!res.ok) throw new Error(`Assign role "${roleName}" to ${userId} failed (${res.status})`);
}

async function readCsv(path: string): Promise<EmployeeRow[]> {
  const rl = readline.createInterface({ input: fs.createReadStream(path) });
  const rows: EmployeeRow[] = [];
  let headers: string[] = [];
  let first = true;
  for await (const line of rl) {
    if (!line.trim()) continue;
    const cells = line.split(",").map((c) => c.trim());
    if (first) {
      headers = cells;
      first = false;
      continue;
    }
    const row = Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ""])) as unknown as EmployeeRow;
    rows.push(row);
  }
  return rows;
}

async function main() {
  const csvPath = process.argv[2];
  if (!csvPath) {
    console.error("Usage: npx ts-node import-employees.script.ts <path-to-csv>");
    process.exit(1);
  }
  if (!ADMIN_PASSWORD) throw new Error("KEYCLOAK_ADMIN_PASSWORD env var is required");

  const rows = await readCsv(csvPath);
  console.log(`Loaded ${rows.length} rows from ${csvPath}`);

  const pg = new Client(PG_CONFIG);
  await pg.connect();

  const token = await getAdminToken();
  let ok = 0;
  let failed = 0;

  for (const row of rows) {
    try {
      const orgCheck = await pg.query('SELECT "orgUnitId" FROM org_units WHERE "orgUnitId" = $1', [row.org_unit_slug]);
      if (orgCheck.rowCount === 0) {
        throw new Error(`org_unit_slug "${row.org_unit_slug}" does not exist in org_units — check the slug list first`);
      }

      const { userId, temporaryPassword } = await createKeycloakUser(token, row);
      await assignRole(token, userId, row.role_level);
      await pg.query(
        'INSERT INTO user_org_units ("userId", "orgUnitId", position) VALUES ($1, $2, $3)',
        [userId, row.org_unit_slug, row.position || null]
      );
      // Printed once to whoever runs this script (their own terminal) so
      // they have something to relay to the new hire — this is the only
      // place the random password is ever surfaced for this import path, it
      // is never written to Postgres or any other log.
      console.log(`✓ ${row.username} -> ${userId} (${row.org_unit_slug}, ${row.role_level}) — temp password: ${temporaryPassword}`);
      ok++;
    } catch (err: any) {
      console.error(`✗ ${row.username}: ${err.message}`);
      failed++;
    }
  }

  await pg.end();
  console.log(`\nDone. ${ok} created, ${failed} failed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
