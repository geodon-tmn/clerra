import path from "node:path";
import { mkdirSync } from "node:fs";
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

const globalForDb = globalThis as unknown as { clerraDb?: Promise<DB> };

/** The shared connection, created once and migrated on first use. */
export function getDb(): Promise<DB> {
  if (!globalForDb.clerraDb) {
    globalForDb.clerraDb = (async () => {
      const db = await connect();
      await migrateDb(db);
      return db;
    })();
  }
  return globalForDb.clerraDb;
}

export async function migrateDb(db: DB) {
  const migrationsFolder = path.join(process.cwd(), "db", "migrations");
  if (process.env.DATABASE_URL) {
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    await migrate(db as never, { migrationsFolder });
  } else {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(db, { migrationsFolder });
  }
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
