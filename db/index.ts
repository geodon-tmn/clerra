import path from "node:path";
import { mkdirSync, readFileSync } from "node:fs";
import * as schema from "./schema";

/**
 * Database connection. On Replit, DATABASE_URL points at its PostgreSQL database.
 * Without it (local development, tests) an embedded Postgres (PGlite) is used,
 * stored in data/pglite, so nothing extra has to be installed.
 */
type DB = Awaited<ReturnType<typeof connect>>;

async function connect(url = process.env.DATABASE_URL) {
  if (url) {
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { default: postgres } = await import("postgres");
    return drizzle(postgres(url, { max: 5 }), { schema }) as unknown as ReturnType<typeof import("drizzle-orm/pglite").drizzle<typeof schema>>;
  }
  const { drizzle } = await import("drizzle-orm/pglite");
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), "data", "pglite");
  if (dir !== "memory://") mkdirSync(dir, { recursive: true });
  return drizzle(new PGlite(dir), { schema });
}

const globalForDb = globalThis as unknown as { clerraDb?: Promise<DB>; clerraMigrated?: string; clerraMigrating?: Promise<void> };

const migrationsFolder = () => path.join(process.cwd(), "db", "migrations");

/** The newest database update in the code, e.g. "0005_checks_version". */
let builtLatest: string | undefined;
function latestMigration(): string {
  // A published app's code doesn't change while it runs, so read the list once there.
  if (process.env.NODE_ENV === "production" && builtLatest !== undefined) return builtLatest;
  return (builtLatest = readLatestMigration());
}
function readLatestMigration(): string {
  try {
    const journal = JSON.parse(readFileSync(path.join(migrationsFolder(), "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
    return journal.entries.at(-1)?.tag ?? "";
  } catch {
    return "";
  }
}

/**
 * The shared connection, created once. Database updates (migrations) are applied on first use,
 * and again whenever the code brings a newer one: after a git pull, the running app catches up
 * on its next request, without a restart.
 */
export async function getDb(): Promise<DB> {
  globalForDb.clerraDb ??= connect();
  const db = await globalForDb.clerraDb;
  const latest = latestMigration();
  if (globalForDb.clerraMigrated !== latest) {
    globalForDb.clerraMigrating ??= migrateDb(db)
      .then(() => {
        globalForDb.clerraMigrated = latest;
      })
      .finally(() => {
        globalForDb.clerraMigrating = undefined;
      });
    await globalForDb.clerraMigrating;
  }
  return db;
}

export async function migrateDb(db: DB) {
  if (process.env.DATABASE_URL) {
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    await migrate(db as never, { migrationsFolder: migrationsFolder() });
  } else {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(db, { migrationsFolder: migrationsFolder() });
  }
  const { repairSchema } = await import("./repair");
  await repairSchema(db as never, migrationsFolder());
}

/** A fresh in-memory database for tests. */
export async function testDb() {
  const { drizzle } = await import("drizzle-orm/pglite");
  const { PGlite } = await import("@electric-sql/pglite");
  const db = drizzle(new PGlite(), { schema });
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "db", "migrations") });
  return db;
}

export type Database = DB;
export { schema };
