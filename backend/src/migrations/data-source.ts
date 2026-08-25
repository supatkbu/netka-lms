import "reflect-metadata";
import { DataSource } from "typeorm";
import { getReportingDatabaseConfig } from "./environment";

const database = getReportingDatabaseConfig();
const entityGlob = `${__dirname.replace(/\\/g, "/")}/../**/*.entity.{js,ts}`;
const migrationGlob = `${__dirname.replace(/\\/g, "/")}/*.migration.{js,ts}`;

// Single CLI/production migration DataSource. It never synchronizes or
// auto-runs migrations; operator commands remain explicit and reviewable.
export const AppDataSource = new DataSource({
  type: "postgres",
  ...database,
  synchronize: false,
  migrationsRun: false,
  entities: [entityGlob],
  migrations: [migrationGlob],
  migrationsTableName: "typeorm_migrations",
});

