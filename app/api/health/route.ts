import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { clients, documents, users } from "@/db/schema";
import { currentUser } from "@/lib/auth";
import { errorText } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * Is the database reachable and up to date? (NFR-05). Anyone gets ok true or false; a signed-in
 * admin also gets each step and the database's own reason when one fails. Open
 * /api/health in a browser while signed in as admin.
 */
export async function GET() {
  const steps: { step: string; ok: boolean; ms: number; result?: unknown; error?: string }[] = [];
  const run = async (step: string, fn: () => Promise<unknown>) => {
    const t = Date.now();
    try {
      const result = await fn();
      steps.push({ step, ok: true, ms: Date.now() - t, result });
      return true;
    } catch (e) {
      steps.push({ step, ok: false, ms: Date.now() - t, error: errorText(e) });
      return false;
    }
  };
  let db: Awaited<ReturnType<typeof getDb>> | undefined;
  const connected = await run("connect and apply database updates", async () => {
    db = await getDb();
    return process.env.DATABASE_URL ? "PostgreSQL (DATABASE_URL)" : "local PGlite";
  });
  if (connected && db) {
    const d = db;
    await run("database answers", () => d.execute(sql`select now() as now`).then(() => "yes"));
    await run("database updates applied", () =>
      d.execute(sql`select count(*)::int as applied, max(created_at)::text as latest from drizzle.__drizzle_migrations`).then((r) => (r as unknown as { rows?: unknown[] }).rows?.[0] ?? (r as unknown as unknown[])[0]),
    );
    await run("read businesses", () => d.select({ id: clients.id, closedAt: clients.closedAt }).from(clients).limit(1).then((r) => `${r.length} row`));
    await run("read people", () => d.select({ id: users.id, termsVersion: users.termsVersion }).from(users).limit(1).then((r) => `${r.length} row`));
    await run("read receipts", () => d.select().from(documents).limit(1).then((r) => `${r.length} row`));
  }
  const ok = steps.every((s) => s.ok);
  let admin = false;
  try {
    admin = (await currentUser())?.role === "admin";
  } catch {
    admin = false; // the database being down shouldn't hide the answer
  }
  return NextResponse.json(admin ? { ok, at: new Date().toISOString(), steps } : { ok }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
