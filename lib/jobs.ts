import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { errorText } from "./errors";
import { getDb } from "@/db";
import { documents } from "@/db/schema";
import { MAX_ATTEMPTS, processDocument, salvageFailed } from "./documents";
import { configuredProviders, type Provider } from "./extract/providers";

/**
 * Background reading of documents (NFR-07). Uploads return at once; documents are read here,
 * two at a time, so a slow model never holds up the app. Documents left waiting (for example
 * after a restart) are picked up again by `resumeWaiting`.
 *
 * This in-process queue is enough for Release 1 on one server; pg-boss replaces it when more
 * than one server runs the app.
 */
const CONCURRENCY = 2;
const STUCK_MS = 5 * 60_000;

const g = globalThis as unknown as { clerraQueue?: { waiting: string[]; queued: Set<string>; running: number } };
const q = (g.clerraQueue ??= { waiting: [], queued: new Set(), running: 0 });

/** The model used for documents: EXTRACTION_PROVIDER if set, else Anthropic, else the first configured. */
export function extractionProvider(): Provider | null {
  const all = configuredProviders();
  const wanted = process.env.EXTRACTION_PROVIDER?.trim();
  return all.find((p) => p.id === wanted) ?? all.find((p) => p.id === "anthropic") ?? all.find((p) => p.id !== "test") ?? all[0] ?? null;
}

export function enqueue(...ids: string[]) {
  for (const id of ids) {
    if (q.queued.has(id)) continue;
    q.queued.add(id);
    q.waiting.push(id);
  }
  pump();
}

function pump() {
  while (q.running < CONCURRENCY && q.waiting.length) {
    const id = q.waiting.shift()!;
    q.running++;
    (async () => {
      try {
        await processDocument(await getDb(), id, extractionProvider());
      } catch (e) {
        console.error(`[jobs] document ${id} failed:`, errorText(e));
        try {
          const db = await getDb();
          await db.update(documents).set({ status: "failed", error: "Something went wrong while reading. Retry from the admin portal." }).where(eq(documents.id, id));
        } catch {}
      } finally {
        q.running--;
        q.queued.delete(id);
        pump();
      }
    })();
  }
}

/**
 * Queue documents waiting to be read: new ones at once; ones whose last reading failed after a
 * pause that grows with each attempt (1, 2, 3 minutes); ones stuck mid-read for over 5 minutes;
 * and ones marked "Couldn't read" that still have attempts left (from before retries existed).
 */
export async function resumeWaiting() {
  const db = await getDb();
  await salvageFailed(db);
  const now = Date.now();
  const rows = await db
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        isNull(documents.deletedAt),
        or(
        and(eq(documents.status, "received"), or(eq(documents.attempts, 0), lt(documents.updatedAt, sql`now() - (${documents.attempts} * interval '1 minute')`))),
        and(eq(documents.status, "reading"), lt(documents.updatedAt, new Date(now - STUCK_MS))),
        and(eq(documents.status, "failed"), lt(documents.attempts, MAX_ATTEMPTS)),
        ),
      ),
    )
    .limit(50);
  enqueue(...rows.map((r) => r.id));
  // Bring older readings up to the current checks in the background, not on page visits (NFR-01).
  if (!q.running && !q.waiting.length) {
    const { recheckStale } = await import("./documents");
    const n = await recheckStale(db);
    if (n) console.log(`[recheck] ${n} reading(s) brought up to the current checks`);
  }
}

const w = globalThis as unknown as { clerraWorker?: ReturnType<typeof setInterval>; clerraEraser?: ReturnType<typeof setInterval> };

/** Erase closed accounts and old sign-up requests when they fall due (WEB-05). */
async function eraseDue() {
  const { eraseExpired } = await import("./erase");
  const r = await eraseExpired(await getDb());
  if (r.businesses || r.signups) console.log(`[erase] erased ${r.businesses} closed business(es) and ${r.signups} old sign-up request(s)`);
}

/** Check for waiting documents every 30 seconds, from server start (see instrumentation.ts). */
export function startWorker() {
  if (w.clerraWorker) return;
  const tick = () => void resumeWaiting().catch((e) => console.error("[jobs] resume failed:", errorText(e)));
  w.clerraWorker = setInterval(tick, 30_000);
  setTimeout(tick, 3_000);
  const erase = () => void eraseDue().catch((e) => console.error("[erase] clean-up failed:", errorText(e)));
  w.clerraEraser ??= setInterval(erase, 6 * 3600_000);
  setTimeout(erase, 60_000);
}

/** For tests: wait until the queue is empty. */
export async function drain(timeoutMs = 10_000) {
  const end = Date.now() + timeoutMs;
  while ((q.running || q.waiting.length) && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
}

export const queueSize = () => ({ waiting: q.waiting.length, running: q.running });
