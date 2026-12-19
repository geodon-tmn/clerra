import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { clients, documents, extractions, type Document, type User } from "@/db/schema";
import { audit } from "./audit";
import { canSeeClient, isStaffRole } from "./auth/core";
import { Forbidden, getSettings } from "./clients";
import { prepareFile, uploadMime } from "./extract/prepare";
import type { Provider } from "./extract/providers";
import { runExtraction } from "./extract/run";
import type { Extraction } from "./extract/schema";
import { fileStore, sha256 } from "./files";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export type DocFlag = { code: string; message: string; field?: string };

export class UploadError extends Error {}

const extOf = (name: string) => {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i).toLowerCase() : "";
};

/**
 * Accept one uploaded file (CAP-04, CAP-05): check it, store the original unchanged with its
 * SHA-256, and create a Document waiting to be read. A file already sent by this business is
 * still accepted, and flagged as a duplicate (VAL-01).
 */
export async function acceptUpload(
  db: Database,
  user: User,
  file: { name: string; bytes: Buffer },
  channel: "upload" | "whatsapp" | "email" = "upload",
): Promise<Document> {
  if (!user.clientId || isStaffRole(user.role)) throw new Forbidden();
  const [client] = await db.select().from(clients).where(eq(clients.id, user.clientId));
  if (!client) throw new Forbidden();
  if (client.status !== "active") throw new UploadError("Your account isn't active yet, so documents can't be sent.");
  const name = file.name.trim().slice(0, 200) || "document";
  const mimeType = uploadMime(name);
  if (!mimeType) throw new UploadError(`${name}: use a photo (JPG, PNG, HEIC), a PDF, or a CSV or Excel (.xlsx) file.`);
  if (file.bytes.length === 0) throw new UploadError(`${name} is empty.`);
  if (file.bytes.length > MAX_UPLOAD_BYTES) throw new UploadError(`${name} is larger than 20 MB.`);

  const hash = sha256(file.bytes);
  const id = randomUUID();
  const now = new Date();
  const storageKey = `${client.id}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${id}${extOf(name)}`;
  await fileStore().put(storageKey, file.bytes);

  const [same] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.clientId, client.id), eq(documents.sha256, hash)))
    .orderBy(documents.createdAt)
    .limit(1);
  const flags: DocFlag[] = same ? [{ code: "DUPLICATE_FILE", message: "This exact file was sent before." }] : [];

  const [doc] = await db
    .insert(documents)
    .values({
      id,
      clientId: client.id,
      uploadedBy: user.id,
      channel,
      fileName: name,
      mimeType,
      sizeBytes: file.bytes.length,
      sha256: hash,
      storageKey,
      flags,
      duplicateOf: same?.id ?? null,
    })
    .returning();
  await audit(db, { userId: user.id, clientId: client.id, objectType: "document", objectId: doc.id, action: "upload", newValue: { fileName: name, sizeBytes: doc.sizeBytes, sha256: hash, channel } });
  return doc;
}

/** Documents of one business, newest first. Owners and staff see only their own (NFR-03). */
export async function listDocuments(db: Database, user: User, clientId: string, limit = 100): Promise<Document[]> {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  return db.select().from(documents).where(eq(documents.clientId, clientId)).orderBy(desc(documents.createdAt)).limit(limit);
}

export async function countDocuments(db: Database, user: User, clientId: string): Promise<number> {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(documents).where(eq(documents.clientId, clientId));
  return Number(r?.n ?? 0);
}

export async function getDocument(db: Database, user: User, id: string): Promise<Document | undefined> {
  const [doc] = await db.select().from(documents).where(eq(documents.id, id));
  if (!doc) return undefined;
  if (!canSeeClient(user, doc.clientId)) return undefined;
  return doc;
}

/** The original file, byte for byte (CAP-05). */
export async function readOriginal(db: Database, user: User, id: string) {
  const doc = await getDocument(db, user, id);
  if (!doc) return undefined;
  return { doc, bytes: await fileStore().get(doc.storageKey) };
}

/** Every extraction of a document, newest first. Clerra staff only. */
export async function listExtractions(db: Database, user: User, documentId: string) {
  if (!isStaffRole(user.role)) throw new Forbidden();
  return db.select().from(extractions).where(eq(extractions.documentId, documentId)).orderBy(desc(extractions.createdAt));
}

type Summary = { supplierName: string | null; billNo: string | null; docDate: string | null; total: number | null };

const money2 = (n: number | null) => (n === null || !Number.isFinite(n) ? null : n.toFixed(2));

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Possible duplicates by content (VAL-01): the same supplier and bill number, or the same total
 * with a date within the window. `others` are the business's other documents.
 */
export function findDuplicates(doc: Summary, others: (Summary & { id: string })[], windowDays: number): { flags: DocFlag[]; duplicateOf: string | null } {
  const flags: DocFlag[] = [];
  let duplicateOf: string | null = null;
  const supplier = norm(doc.supplierName);
  const bill = norm(doc.billNo);
  if (supplier && bill) {
    const hit = others.find((o) => norm(o.supplierName) === supplier && norm(o.billNo) === bill);
    if (hit) {
      flags.push({ code: "DUPLICATE_BILL", message: `Same supplier and bill number as an earlier document.` });
      duplicateOf = hit.id;
    }
  }
  if (doc.total !== null && doc.docDate) {
    const day = Date.parse(doc.docDate);
    const hit = others.find(
      (o) =>
        o.id !== duplicateOf &&
        o.total !== null &&
        Math.abs(Number(o.total) - doc.total!) < 0.005 &&
        o.docDate &&
        Math.abs(Date.parse(o.docDate) - day) <= windowDays * 86_400_000 &&
        (!supplier || !norm(o.supplierName) || norm(o.supplierName) === supplier),
    );
    if (hit) {
      flags.push({ code: "POSSIBLE_DUPLICATE", message: `Same total and a date within ${windowDays} days of an earlier document.` });
      duplicateOf ??= hit.id;
    }
  }
  return { flags, duplicateOf };
}

const summaryOf = (e: Extraction) => ({
  supplierName: e.supplier.value,
  billNo: e.bill_no.value,
  docDate: e.date.value,
  total: e.total.value,
  subtotal: e.subtotal.value,
  vat: e.vat.value,
  currency: e.currency.value,
  category: e.suggested_category.value,
  paymentStatus: e.payment_status.value,
  lineCount: e.lines.length,
});

/**
 * Read one document with a model (NFR-07: called from the background queue, never from a
 * request). Every run is saved as a new extraction (EXT-05, AUD-02); the document keeps a summary
 * of the latest, its flags (VAL-01 to VAL-05) and moves to "checking", waiting for Clerra's review.
 */
export async function processDocument(db: Database, documentId: string, provider: Provider | null, today = new Date()) {
  const [doc] = await db
    .update(documents)
    .set({ status: "reading", attempts: sql`${documents.attempts} + 1`, error: null })
    .where(eq(documents.id, documentId))
    .returning();
  if (!doc) return;
  const fail = async (error: string) => {
    await db.update(documents).set({ status: "failed", error }).where(eq(documents.id, documentId));
  };
  if (!provider) return fail("No model is configured. Set ANTHROPIC_API_KEY and ANTHROPIC_MODEL.");

  let prepared;
  try {
    prepared = await prepareFile(doc.fileName, await fileStore().get(doc.storageKey));
  } catch (e) {
    return fail(`Couldn't open the file: ${(e as Error).message}`);
  }

  const run = await runExtraction(provider, prepared, today);
  await db.insert(extractions).values({
    documentId: doc.id,
    clientId: doc.clientId,
    provider: run.provider,
    model: run.model,
    promptVersion: run.promptVersion,
    raw: run.raw,
    result: run.extraction,
    inferred: run.inferred,
    flags: run.flags,
    error: run.error,
    inputTokens: run.inputTokens,
    outputTokens: run.outputTokens,
    costUsd: run.costUsd === null ? null : String(run.costUsd),
    ms: run.ms,
  });
  if (!run.extraction) return fail(run.error ?? "The model returned nothing usable.");

  const summary = summaryOf(run.extraction);
  const { duplicateWindowDays } = await getSettings(db);
  const others = await db
    .select({ id: documents.id, supplierName: documents.supplierName, billNo: documents.billNo, docDate: documents.docDate, total: documents.total })
    .from(documents)
    .where(and(eq(documents.clientId, doc.clientId), ne(documents.id, doc.id)));
  const dup = findDuplicates(summary, others.map((o) => ({ ...o, total: o.total === null ? null : Number(o.total) })), duplicateWindowDays);
  const keep = (doc.flags ?? []).filter((f) => f.code === "DUPLICATE_FILE");
  await db
    .update(documents)
    .set({
      status: "checking",
      supplierName: summary.supplierName,
      billNo: summary.billNo,
      docDate: summary.docDate,
      total: money2(summary.total),
      subtotal: money2(summary.subtotal),
      vat: money2(summary.vat),
      currency: summary.currency,
      category: summary.category,
      paymentStatus: summary.paymentStatus,
      lineCount: summary.lineCount,
      flags: [...keep, ...dup.flags, ...run.flags],
      duplicateOf: doc.duplicateOf ?? dup.duplicateOf,
    })
    .where(eq(documents.id, doc.id));
}

/** Put a failed document back in the queue. Clerra staff only. */
export async function retryDocument(db: Database, user: User, id: string) {
  if (!isStaffRole(user.role)) throw new Forbidden();
  const doc = await getDocument(db, user, id);
  if (!doc) throw new Error("Document not found.");
  await db.update(documents).set({ status: "received", error: null }).where(eq(documents.id, id));
  await audit(db, { userId: user.id, clientId: doc.clientId, objectType: "document", objectId: id, action: "retry" });
}

/** Flags that are notes, not problems: they don't make an entry "need a look". */
const NOTE_ONLY = new Set(["VAT_INFERRED"]);

/** Each flag in plain words for the business owner (NFR-13). */
const PLAIN: Record<string, (f: DocFlag) => string> = {
  DUPLICATE_FILE: () => "You sent this exact file before.",
  DUPLICATE_BILL: () => "Same supplier and bill number as an earlier receipt.",
  POSSIBLE_DUPLICATE: () => "Same total and a similar date as an earlier receipt.",
  NOT_RECEIPT: () => "This doesn't look like a receipt or bill.",
  HANDWRITTEN: () => "Handwritten: check the amounts and date.",
  MISSING_FIELD: (f) => `The ${fieldName(f.field)} couldn't be found.`,
  LOW_CONFIDENCE: (f) => (f.field?.startsWith("lines.") ? `Line ${Number(f.field.split(".")[1]) + 1} was hard to read.` : `The ${fieldName(f.field)} was hard to read.`),
  TOTAL_MISMATCH: () => "Subtotal and VAT don't add up to the total.",
  LINES_MISMATCH: () => "The items don't add up to the total.",
  VAT_RATE: () => "The VAT doesn't match the standard rate.",
  FUTURE_DATE: () => "The date is in the future.",
  OLD_DATE: () => "The date is more than 90 days ago.",
};
const FIELD_NAMES: Record<string, string> = { supplier: "supplier", date: "date", total: "total", subtotal: "subtotal", vat: "VAT", bill_no: "bill number", currency: "currency" };
const fieldName = (f?: string) => (f && FIELD_NAMES[f]) || "detail";

export const plainFlag = (f: DocFlag) => (PLAIN[f.code] ?? (() => f.message))(f);
export const attentionFlags = (d: Pick<Document, "flags">) => (d.flags ?? []).filter((f) => !NOTE_ONLY.has(f.code));

export type EntryStatus = { label: string; tone: "muted" | "warn" | "ok" | "error"; reasons: string[] };

/** Where an entry is up to, for the business owner. Entries appear in their table as soon as they're read. */
export function entryStatus(d: Pick<Document, "status" | "flags">): EntryStatus {
  if (d.status === "received" || d.status === "reading") return { label: "Reading…", tone: "muted", reasons: [] };
  if (d.status === "failed") return { label: "Couldn't read", tone: "error", reasons: ["We couldn't read this one. We'll look at it and fill it in."] };
  const reasons = [...new Set(attentionFlags(d).map(plainFlag))];
  return reasons.length ? { label: "Needs a look", tone: "warn", reasons } : { label: "Ready", tone: "ok", reasons: [] };
}

export type EntryLine = { description: string; quantity: number | null; amount: number | null; taxCode: string | null };
export type Entry = Document & { lines: EntryLine[] };

/**
 * A business's entries: each read document with its line items from the latest reading, newest
 * receipt date first (POR-04, POR-07). Optional filters: a month (YYYY-MM) and a search across
 * supplier, bill number, file name and total.
 */
export async function listEntries(db: Database, user: User, clientId: string, opts: { month?: string; q?: string; limit?: number } = {}): Promise<Entry[]> {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  let docs = await db.select().from(documents).where(eq(documents.clientId, clientId)).orderBy(desc(documents.createdAt)).limit(opts.limit ?? 1000);
  const ids = docs.filter((d) => d.status === "checking").map((d) => d.id);
  const latest = new Map<string, Extraction>();
  if (ids.length) {
    const runs = await db
      .select({ documentId: extractions.documentId, result: extractions.result, createdAt: extractions.createdAt })
      .from(extractions)
      .where(and(inArray(extractions.documentId, ids), isNotNull(extractions.result)))
      .orderBy(desc(extractions.createdAt));
    for (const r of runs) if (!latest.has(r.documentId)) latest.set(r.documentId, r.result as Extraction);
  }
  // Fill the newer summary columns for entries read before they existed.
  for (const d of docs) {
    const e = latest.get(d.id);
    if (e && d.lineCount === null) {
      const s = summaryOf(e);
      const patch = { subtotal: money2(s.subtotal), vat: money2(s.vat), category: s.category, paymentStatus: s.paymentStatus, lineCount: s.lineCount };
      await db.update(documents).set(patch).where(eq(documents.id, d.id));
      Object.assign(d, patch);
    }
  }
  if (opts.month) docs = docs.filter((d) => (d.docDate ?? d.createdAt.toISOString()).startsWith(opts.month!));
  const q = opts.q?.trim().toLowerCase();
  if (q) docs = docs.filter((d) => [d.supplierName, d.billNo, d.fileName, d.total, d.category].some((v) => v && String(v).toLowerCase().includes(q)));
  const key = (d: Document) => d.docDate ?? d.createdAt.toISOString().slice(0, 10);
  docs.sort((a, b) => (key(a) === key(b) ? +b.createdAt - +a.createdAt : key(a) < key(b) ? 1 : -1));
  return docs.map((d) => ({
    ...d,
    lines: (latest.get(d.id)?.lines ?? []).map((l) => ({ description: l.description, quantity: l.quantity, amount: l.amount, taxCode: l.tax_code })),
  }));
}

/** Months that have entries, newest first, for the month filter. */
export function entryMonths(entries: Pick<Document, "docDate" | "createdAt">[]) {
  return [...new Set(entries.map((d) => (d.docDate ?? d.createdAt.toISOString()).slice(0, 7)))].filter((m) => /^\d{4}-\d{2}$/.test(m)).sort().reverse();
}
