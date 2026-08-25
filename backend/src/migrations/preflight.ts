import { readdirSync } from "node:fs";
import { AppDataSource } from "./data-source";
import {
  getReportingDatabaseConfig,
  isTypeOrmSynchronizeEnabled,
  requireKeycloakAudience,
  requireRuntimeEnvironment,
} from "./environment";

function migrationFiles(): string[] {
  return readdirSync(__dirname)
    .filter((name) => name.endsWith(".migration.js") || name.endsWith(".migration.ts"))
    .sort();
}

function runStaticChecks(): string[] {
  const environment = requireRuntimeEnvironment();
  getReportingDatabaseConfig();
  requireKeycloakAudience();
  if (isTypeOrmSynchronizeEnabled() && environment === "production") {
    throw new Error("TYPEORM_SYNCHRONIZE cannot be enabled in production.");
  }

  const files = migrationFiles();
  const baselineFiles = files.filter((name) => name.includes(".baseline.migration."));
  if (environment === "production" && baselineFiles.length !== 1) {
    throw new Error(
      "BASELINE_REQUIRED: exactly one reviewed *.baseline.migration file is required. Feature migrations do not replace live-schema inventory and restore rehearsal evidence.",
    );
  }
  return files;
}

async function main(): Promise<void> {
  const files = runStaticChecks();
  if (process.argv.includes("--static")) {
    console.log(`Deployment static preflight passed (${files.length} migration file(s)).`);
    return;
  }

  await AppDataSource.initialize();
  try {
    const hasPendingMigrations = await AppDataSource.showMigrations();
    if (hasPendingMigrations) {
      throw new Error(
        "PENDING_MIGRATIONS: database schema is behind the reviewed migration set; backend startup is blocked.",
      );
    }
    console.log(`Migration preflight passed (${files.length} migration file(s), none pending).`);
  } finally {
    await AppDataSource.destroy();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Migration preflight failed: ${message}`);
  process.exitCode = 1;
});
