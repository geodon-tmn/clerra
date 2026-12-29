import path from "node:path";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import * as schema from "./schema";

/**
 * Self-repair after migrations (NFR-05). Drizzle decides what to apply from its record of
 * applied updates. If that record is ahead of the real tables (a copied or synced database),
 * it skips updates forever and every query on a new column fails. So after migrating we
 * compare the tables and columns the code expects with what the database has and, if any are
 * missing, replay every update, skipping what already exists. Every update is additive
 * (create table, add column, add index or enum value), so replaying is safe.
 */
type Exec = { execute: (q: ReturnType<typeof sql.raw>) => Promise<unknown> };

const ALREADY_EXISTS = new Set(["42P07", "42701", "42710", "42P06", "42P16", "23505"]);

export function expectedColumns(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const value of Object.values(schema)) {
    if (!(value instanceof PgTable)) continue;
    const cfg = getTableConfig(value);
    out.set(cfg.name, new Set(cfg.columns.map((c) => c.name)));
  }
  return out;
}

function rowsOf(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  return ((result as { rows?: Record<string, unknown>[] }).rows ?? []) as Record<string, unknown>[];
}

export async function missingColumns(db: Exec): Promise<string[]> {
  const rows = rowsOf(await db.execute(sql.raw(`select table_name, column_name from information_schema.columns where table_schema = 'public'`)));
  const have = new Map<string, Set<string>>();
  for (const r of rows) {
    const t = String(r.table_name);
    if (!have.has(t)) have.set(t, new Set());
    have.get(t)!.add(String(r.column_name));
  }
  const missing: string[] = [];
  for (const [table, cols] of expectedColumns()) {
    const got = have.get(table);
    for (const c of cols) if (!got?.has(c)) missing.push(`${table}.${c}`);
  }
  return missing;
}

function codeOf(e: unknown): string | undefined {
  let cur = e as { code?: string; cause?: unknown } | undefined;
  for (let i = 0; cur && i < 4; i++) {
    if (cur.code) return cur.code;
    cur = cur.cause as typeof cur;
  }
  return undefined;
}

/** Replays every update if anything is missing. Returns what was missing (empty when all was fine). */
export async function repairSchema(db: Exec, migrationsFolder: string): Promise<string[]> {
  const missing = await missingColumns(db);
  if (!missing.length) return [];
  console.error(`[db] database is missing ${missing.join(", ")}: re-applying database updates`);
  const journal = JSON.parse(readFileSync(path.join(migrationsFolder, "meta", "_journal.json"), "utf8")) as { entries: { tag: string }[] };
  for (const { tag } of journal.entries) {
    const text = readFileSync(path.join(migrationsFolder, `${tag}.sql`), "utf8");
    for (const stmt of text.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean)) {
      try {
        await db.execute(sql.raw(stmt));
      } catch (e) {
        if (!ALREADY_EXISTS.has(codeOf(e) ?? "")) throw e;
      }
    }
  }
  const still = await missingColumns(db);
  if (still.length) throw new Error(`Database still missing ${still.join(", ")} after re-applying updates`);
  console.error(`[db] repaired: ${missing.length} missing column(s) added`);
  return missing;
}
