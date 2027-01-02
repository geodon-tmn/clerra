import { randomUUID } from "node:crypto";
import { errorText } from "./errors";
import { and, desc, eq, inArray, isNotNull, isNull, lt, ne, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { accounts, clients, documents, extractions, suppliers, users, type Document, type User } from "@/db/schema";
import { normName, recogniseSupplier, type SupplierHistory } from "./extract/suppliers";
import { applyDateOrder, learnOrder, type DateEvidence } from "./extract/date-order";
import { applyAccounts, chartName, learnedAccount, plainLine } from "./extract/accounts";
import { audit } from "./audit";
import { canSeeClient, isStaffRole } from "./auth/core";
import { Forbidden, getSettings } from "./clients";
import { prepareFile, uploadMime } from "./extract/prepare";
import type { Provider } from "./extract/providers";
import { parseExtraction } from "./extract/parse";
import { finishExtraction, runExtraction } from "./extract/run";
import type { Extraction, Line } from "./extract/schema";
import { runChecks, type Flag } from "./extract/checks";
import { z } from "zod";
import { fileStore, sha256 } from "./files";
import { applySupplierNames, applyWording, supplierKey, supplierTrust, trustFlags, wasCorrected, type TrustEvidence } from "./extract/lessons";
import { activeLessons, learnFromCorrection } from "./learning";
import { SETTINGS } from "./settings";
import { canonicalValue, isSplit, resolveCustom, type CustomField } from "./custom-fields";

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
  /** An admin sending documents on a business's behalf names the business. */
  forClientId?: string,
): Promise<Document> {
  // The business's own people send to their business. A Clerra admin can send for any business;
  // the upload is recorded under the admin's name.
  const clientId = isStaffRole(user.role) ? (user.role === "admin" ? forClientId : undefined) : user.clientId;
  if (!clientId || (!isStaffRole(user.role) && forClientId && forClientId !== user.clientId)) throw new Forbidden();
  const [client] = await db.select().from(clients).where(eq(clients.id, clientId));
  if (!client) throw new Forbidden();
  if (client.status !== "active") throw new UploadError(isStaffRole(user.role) ? `${client.name} isn't active yet, so documents can't be sent for it.` : "Your account isn't active yet, so documents can't be sent.");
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
    .where(and(eq(documents.clientId, client.id), eq(documents.sha256, hash), isNull(documents.deletedAt)))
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
  await audit(db, { userId: user.id, clientId: client.id, objectType: "document", objectId: doc.id, action: "upload", newValue: { fileName: name, sizeBytes: doc.sizeBytes, sha256: hash, channel, onBehalf: isStaffRole(user.role) } });
  return doc;
}

/** Documents of one business, newest first. Owners and staff see only their own business's, and not deleted ones (NFR-03). */
export async function listDocuments(db: Database, user: User, clientId: string, limit = 100): Promise<Document[]> {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  const where = isStaffRole(user.role) ? eq(documents.clientId, clientId) : and(eq(documents.clientId, clientId), isNull(documents.deletedAt));
  return db.select().from(documents).where(where).orderBy(desc(documents.createdAt)).limit(limit);
}

/** Just these documents, for following ones being read (NFR-01): no need to load the whole list. */
export async function documentsByIds(db: Database, user: User, clientId: string, ids: string[]): Promise<Document[]> {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  const wanted = [...new Set(ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)))].slice(0, 100);
  if (!wanted.length) return [];
  return db.select().from(documents).where(and(eq(documents.clientId, clientId), inArray(documents.id, wanted)));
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
  if (doc.deletedAt && !isStaffRole(user.role)) return undefined;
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

/** Bump when the checks or the VAT working-out change: saved readings are re-checked, without calling the model. */
export const CHECKS_VERSION = 8;
/** Longest a page waits for saved readings to be re-checked after an update; the rest follow on later visits. */
/** Re-checking on a page visit is a fallback: the background worker does most of it (NFR-01). */
const RECHECK_BUDGET_MS = 800;
/** Readings tried before a document is marked "Couldn't read". */
export const MAX_ATTEMPTS = 3;
const NO_MODEL = "Waiting for the AI model to be set up (ANTHROPIC_API_KEY and ANTHROPIC_MODEL in Secrets).";

/**
 * Put a finished reading on its document: the summary columns, duplicate checks against earlier
 * documents (VAL-01), and the flags. Shared by new readings and re-checks.
 */
async function applyReading(db: Database, doc: Document, extraction: Extraction, flags: DocFlag[]) {
  const summary = summaryOf(extraction);
  const { duplicateWindowDays } = await getSettings(db);
  // Only documents sent before this one count: the later copy is the duplicate.
  const others = await db
    .select({ id: documents.id, supplierName: documents.supplierName, billNo: documents.billNo, docDate: documents.docDate, total: documents.total })
    .from(documents)
    .where(and(eq(documents.clientId, doc.clientId), ne(documents.id, doc.id), lt(documents.createdAt, doc.createdAt), isNull(documents.deletedAt)));
  const dup = findDuplicates(summary, others.map((o) => ({ ...o, total: o.total === null ? null : Number(o.total) })), duplicateWindowDays);
  const keep = (doc.flags ?? []).filter((f) => f.code === "DUPLICATE_FILE");
  const duplicateOf = keep.length ? doc.duplicateOf : dup.duplicateOf;
  // The business's own fields, such as the unit written on the receipt (ADM-08).
  const custom = resolveCustom(await customFieldsOf(db, doc.clientId), extraction);
  const patch = {
    status: "checking" as const,
    error: null,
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
    flags: [...keep, ...dup.flags, ...flags.filter((f) => !f.code.startsWith("CUSTOM_")), ...custom.flags],
    duplicateOf,
    custom: custom.values,
    checksVersion: CHECKS_VERSION,
  };
  await db.update(documents).set(patch).where(eq(documents.id, doc.id));
  return patch;
}

/**
 * Read one document with a model (NFR-07: called from the background queue, never from a
 * request). Every run is saved as a new extraction (EXT-05, AUD-02); the document gets the summary
 * of the latest and its flags (VAL-01 to VAL-05), and its entry shows in the business's table.
 *
 * A reading that fails is tried again in the background, up to MAX_ATTEMPTS, before the document
 * is marked "Couldn't read". With no model set up, the document waits, without using an attempt.
 */
export async function processDocument(db: Database, documentId: string, provider: Provider | null, today = new Date()) {
  if (!provider) {
    await db.update(documents).set({ status: "received", error: NO_MODEL }).where(eq(documents.id, documentId));
    return;
  }
  const [doc] = await db
    .update(documents)
    .set({ status: "reading", attempts: sql`${documents.attempts} + 1`, error: null })
    .where(eq(documents.id, documentId))
    .returning();
  if (!doc) return;
  const fail = async (error: string) => {
    const last = doc.attempts >= MAX_ATTEMPTS;
    await db.update(documents).set({ status: last ? "failed" : "received", error }).where(eq(documents.id, documentId));
  };

  let prepared;
  try {
    prepared = await prepareFile(doc.fileName, await fileStore().get(doc.storageKey));
  } catch (e) {
    return fail(`Couldn't open the file: ${(e as Error).message}`);
  }

  const chart = await chartOf(db, doc.clientId);
  // The business's latest corrections go with the document as examples (EXT-09).
  const lessons = await activeLessons(db, doc.clientId, SETTINGS.lessonsInPrompt).catch(() => []);
  const run = await runExtraction(provider, prepared, today, { accounts: chart, lessons });
  // After reading: supplier, date order and accounts from the business's own data (EXT-07, EXT-08,
  // EXP-05). The model's own reply stays in `raw`.
  if (run.extraction) {
    const done = await enrichReading(db, doc, run.extraction, run.flags, today);
    run.extraction = done.extraction;
    run.flags = done.flags;
  }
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
  await applyReading(db, doc, run.extraction, run.flags);
}

/**
 * What supplier recognition compares a new document with: the business's supplier list from their
 * books, and their last few hundred documents (with the names they corrected, phone and VAT
 * numbers, bill numbers and items).
 */
/**
 * The steps after a document is read, also used when it's re-checked so they're never lost:
 * recognise the supplier (EXT-07), read an ambiguous date the supplier's way (EXT-08), and put
 * the business's own account names on the bill and its lines (EXP-05). Only the checks about the
 * fields these change are redone; the rest (including worked-out VAT notes) are kept.
 */
/** The business's custom fields (ADM-08). */
export async function customFieldsOf(db: Database, clientId: string): Promise<CustomField[]> {
  const [c] = await db.select({ fields: clients.customFields }).from(clients).where(eq(clients.id, clientId));
  return c?.fields ?? [];
}

/** The business's chart of accounts, names exactly as in their books (SUP-04). */
export async function chartOf(db: Database, clientId: string) {
  return (await db.select({ fullName: accounts.fullName }).from(accounts).where(eq(accounts.clientId, clientId))).map((a) => a.fullName);
}

export async function enrichReading(db: Database, doc: Pick<Document, "id" | "clientId">, reading: Extraction, flags: Flag[], today: Date, known?: SupplierContext) {
  try {
    const ctx = known ?? (await supplierContext(db, doc.clientId, doc.id));
    // A name this supplier printed before, as the business corrected it (EXT-09), then matching (EXT-07).
    const named = applySupplierNames(reading, ctx.lessons);
    const recognised = recogniseSupplier(named.extraction, ctx.names, ctx.history);
    const key = recognised.supplier.value ? normName(recognised.supplier.value) : "";
    const dated = key ? applyDateOrder(recognised, ctx.dates.get(key) ?? [], today) : recognised;
    const accounted = applyAccounts(dated, ctx.chart, key ? learnedAccount(ctx.accountsBySupplier.get(key) ?? []) : null);
    // Lines this supplier printed before, worded as the business corrected them (EXT-09).
    const worded = key ? applyWording(accounted, ctx.lessons.filter((l) => supplierKey(l.supplierName) === key)) : { extraction: accounted, applied: [] };
    const applied = [...named.applied, ...worded.applied];
    // A trusted supplier: fields read with fair confidence aren't flagged (EXT-09). Not on
    // handwritten bills, and not when the supplier itself is only a guess.
    const guessed = flags.some((f) => f.code === "SUPPLIER_GUESS") || (recognised.supplier_match?.how === "history");
    const trusted = !!key && ctx.trusted.has(key) && !reading.handwritten && !guessed && recognised.supplier.confidence >= SETTINGS.trustedConfidence;
    let extraction = worded.extraction;
    if (extraction === reading && !trusted) return { extraction: reading, flags };
    if (trusted || applied.length) extraction = { ...extraction, learned: { trusted, applied } };
    const mine = (f: { field?: string; code: string }) => f.field === "supplier" || f.field === "date" || f.code === "ACCOUNT_NOT_IN_CHART";
    let out = extraction === reading ? flags : [...flags.filter((f) => !mine(f)), ...runChecks(extraction, today).filter(mine)];
    if (trusted) out = trustFlags(extraction, out, SETTINGS.trustedConfidence);
    return { extraction, flags: out };
  } catch (e) {
    console.error("[reading] supplier, date and account steps skipped:", errorText(e));
    return { extraction: reading, flags };
  }
}

export type SupplierContext = Awaited<ReturnType<typeof supplierContext>>;

export async function supplierContext(db: Database, clientId: string, excludeId?: string) {
  const lessonRows = activeLessons(db, clientId).catch(() => []);
  const [list, chartRows, docs, runs] = await Promise.all([
    db.select({ name: suppliers.name }).from(suppliers).where(eq(suppliers.clientId, clientId)),
    db.select({ fullName: accounts.fullName }).from(accounts).where(eq(accounts.clientId, clientId)),
    db
      .select({ id: documents.id, supplierName: documents.supplierName, billNo: documents.billNo, entry: documents.entry, docDate: documents.docDate, reviewedAt: documents.reviewedAt, exportedAt: documents.exportedAt, category: documents.category })
      .from(documents)
      .where(and(eq(documents.clientId, clientId), eq(documents.status, "checking"), isNull(documents.deletedAt), isNotNull(documents.supplierName)))
      .orderBy(desc(documents.createdAt))
      .limit(400),
    db
      .select({ documentId: extractions.documentId, result: extractions.result })
      .from(extractions)
      .where(and(eq(extractions.clientId, clientId), isNotNull(extractions.result)))
      .orderBy(desc(extractions.createdAt))
      .limit(800),
    activeLessons(db, clientId),
  ]);
  const lessons = await lessonRows;
  const latest = new Map<string, Extraction>();
  for (const r of runs) if (!latest.has(r.documentId) && r.result) latest.set(r.documentId, r.result as Extraction);
  const history: SupplierHistory[] = docs
    .filter((d) => d.id !== excludeId && d.supplierName)
    .map((d) => {
      const read = latest.get(d.id);
      const now = (d.entry as Extraction | null) ?? read;
      return {
        supplier: d.supplierName!,
        readAs: [read?.supplier_match?.read, read?.supplier.value, now?.supplier_match?.read].filter((x): x is string => !!x),
        phone: now?.supplier_details?.phone ?? read?.supplier_details?.phone ?? null,
        vatNumber: now?.supplier_details?.vat_number ?? read?.supplier_details?.vat_number ?? null,
        billNo: d.billNo,
        items: (now?.lines ?? []).map((l) => l.description).slice(0, 40),
      };
    });
  // Each supplier's dates as printed and as the business accepted them, for learning day/month order.
  const dates = new Map<string, DateEvidence[]>();
  for (const d of docs) {
    if (d.id === excludeId || !d.supplierName) continue;
    const read = latest.get(d.id);
    const entry = d.entry as Extraction | null;
    const printed = entry?.date_as_printed ?? read?.date_as_printed ?? null;
    if (!printed) continue;
    const key = normName(d.supplierName);
    const list = dates.get(key) ?? [];
    list.push({ printed, iso: d.docDate, confirmed: !!d.reviewedAt || entry?.date.confidence === 1 });
    dates.set(key, list);
  }
  // The accounts each supplier's bills were confirmed or exported under, to reuse (EXP-05).
  const chart = chartRows.map((a) => a.fullName);
  const accountsBySupplier = new Map<string, string[]>();
  for (const d of docs) {
    if (d.id === excludeId || !d.supplierName || !d.category || !chart.includes(d.category)) continue;
    const entry = d.entry as Extraction | null;
    if (!(d.reviewedAt || d.exportedAt || entry?.suggested_category.confidence === 1)) continue;
    const key = normName(d.supplierName);
    accountsBySupplier.set(key, [...(accountsBySupplier.get(key) ?? []), d.category]);
  }
  // Trust (EXT-09): each supplier's latest accepted bills, newest first, and whether the business
  // had to change what was read on them.
  const evidence = new Map<string, TrustEvidence[]>();
  for (const d of docs) {
    if (d.id === excludeId || !d.supplierName) continue;
    // A reading saved by an older version may lack fields: it then just doesn't count towards trust.
    try {
      const read = latest.get(d.id);
      const entry = d.entry as Extraction | null;
      const key = normName(d.supplierName);
      const list = evidence.get(key) ?? [];
      list.push({
        // Accepted: someone said it looks right, it was exported, or they went through it.
        accepted: !!(d.reviewedAt || d.exportedAt || entry),
        corrected: wasCorrected(read, entry),
        handwritten: !!(read?.handwritten || entry?.handwritten),
      });
      evidence.set(key, list);
    } catch {
      /* skip this document */
    }
  }
  const trusted = new Set<string>();
  const streaks = new Map<string, number>();
  for (const [key, list] of evidence) {
    const t = supplierTrust(list, SETTINGS.trustAfterBills);
    streaks.set(key, t.streak);
    if (t.trusted) trusted.add(key);
  }
  return { names: list.map((s) => s.name), history, dates, chart, accountsBySupplier, lessons, trusted, streaks };
}

/** One supplier on the Learned page (EXT-09). */
export type LearnedSupplier = {
  name: string;
  trusted: boolean;
  /** Accepted bills in a row that needed no changes, newest first. */
  streak: number;
  dateOrder: "DMY" | "MDY" | null;
  account: string | null;
  lessons: { id: string; kind: "wording" | "supplier_name" | "number"; printed: string; readValue: string | null; corrected: string; times: number; updatedAt: Date }[];
};

/**
 * Everything Clerra has learned for a business, by supplier (EXT-09): trust, the date order and
 * account it uses, and the corrections it applies. Only the business's own data.
 */
export async function learnedOverview(db: Database, user: User, clientId: string): Promise<LearnedSupplier[]> {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  const { listLessons } = await import("./learning");
  const [ctx, rows] = await Promise.all([supplierContext(db, clientId), listLessons(db, user, clientId)]);
  const out = new Map<string, LearnedSupplier>();
  const get = (key: string, name: string) => {
    let s = out.get(key);
    if (!s) {
      const order = learnOrder(ctx.dates.get(key) ?? []);
      s = { name, trusted: ctx.trusted.has(key), streak: ctx.streaks.get(key) ?? 0, dateOrder: order?.order ?? null, account: learnedAccount(ctx.accountsBySupplier.get(key) ?? []), lessons: [] };
      out.set(key, s);
    }
    return s;
  };
  for (const r of rows) get(r.supplierKey, r.supplierName).lessons.push({ id: r.id, kind: r.kind, printed: r.printed, readValue: r.readValue, corrected: r.corrected, times: r.times, updatedAt: r.updatedAt });
  // Suppliers with no corrections still show when something was learned about them.
  for (const h of ctx.history) {
    const key = normName(h.supplier);
    if (out.has(key)) continue;
    const s = get(key, h.supplier);
    if (!s.trusted && !s.dateOrder && !s.account && !s.streak) out.delete(key);
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Re-run the current checks and VAT working-out on a document's saved reading, without calling
 * the model again. The saved model response is never changed (AUD-02).
 */
export async function recheckDocument(db: Database, doc: Document, known?: SupplierContext) {
  if (doc.entry) {
    // The business's own entry: only bring its accounts in line with the chart.
    const chart = known?.chart ?? (await chartOf(db, doc.clientId).catch(() => []));
    const entry = applyAccounts(doc.entry as Extraction, chart, null);
    if (entry !== doc.entry) await db.update(documents).set({ entry }).where(eq(documents.id, doc.id));
    return applyReading(db, doc, entry, checksForEntry(entry, doc.createdAt));
  }
  const [run] = await db
    .select({ raw: extractions.raw })
    .from(extractions)
    .where(and(eq(extractions.documentId, doc.id), isNotNull(extractions.result)))
    .orderBy(desc(extractions.createdAt))
    .limit(1);
  const text = run?.raw?.[run.raw.length - 1];
  const parsed = text ? parseExtraction(text) : null;
  if (!parsed?.ok) {
    await db.update(documents).set({ checksVersion: CHECKS_VERSION }).where(eq(documents.id, doc.id));
    return null;
  }
  const finished = finishExtraction(parsed.data, doc.createdAt);
  const { extraction, flags } = await enrichReading(db, doc, finished.extraction, finished.flags, doc.createdAt, known);
  return applyReading(db, doc, extraction, flags);
}

/**
 * Delete receipts for a business (POR-07). They disappear from its table, totals, search and
 * exports, and stop counting as duplicates. The original file and every reading are kept for
 * Clerra's records (AUD-02, NFR-05), and an admin can restore them.
 *
 * Owners can delete any of their business's receipts; staff only the ones they sent.
 * Returns how many were deleted.
 */
export async function deleteDocuments(db: Database, user: User, ids: string[]): Promise<number> {
  const unique = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 500);
  if (!unique.length) return 0;
  // The business's owner deletes any of its documents, its staff the ones they sent. A Clerra admin
  // can delete any (e.g. a document sent by mistake); reviewers can't. Deleting hides a document
  // and leaves it out of exports; the original is kept and an admin can restore it (AUD-02).
  const isAdmin = user.role === "admin";
  if (!isAdmin && (!user.clientId || isStaffRole(user.role))) throw new Forbidden();
  const rows = await db.select().from(documents).where(and(inArray(documents.id, unique), isNull(documents.deletedAt)));
  const mine = isAdmin ? rows : rows.filter((d) => d.clientId === user.clientId && (user.role === "owner" || d.uploadedBy === user.id));
  if (mine.length !== rows.length) throw new Forbidden();
  if (!mine.length) return 0;
  const now = new Date();
  await db.update(documents).set({ deletedAt: now, deletedBy: user.id }).where(inArray(documents.id, mine.map((d) => d.id)));
  for (const d of mine) {
    await audit(db, { userId: user.id, clientId: d.clientId, objectType: "document", objectId: d.id, action: "delete", oldValue: { fileName: d.fileName, supplierName: d.supplierName, total: d.total, docDate: d.docDate } });
  }
  return mine.length;
}

/** What the business can correct on an entry (POR-05). Empty means "not on the receipt". */
export const EntryEdit = z.object({
  supplier: z.string().trim().max(200).nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date").nullable(),
  /** The receipt shows no date: record that, rather than leave the date "missing". */
  noDate: z.boolean().default(false),
  billNo: z.string().trim().max(100).nullable(),
  category: z.string().trim().max(200).nullable(),
  paymentStatus: z.enum(["paid", "unpaid"]).nullable(),
  subtotal: z.number().finite().nullable(),
  vat: z.number().finite().nullable(),
  total: z.number().finite().nullable(),
  lines: z
    .array(z.object({ description: z.string().trim().max(300), quantity: z.number().finite().nullable(), amount: z.number().finite().nullable() }))
    .max(300),
});
export type EntryEdit = z.input<typeof EntryEdit>;

const BLANK: Extraction = {
  is_receipt: true, document_type: "receipt", handwritten: false,
  supplier: { value: null, confidence: 0 }, date: { value: null, confidence: 0 }, bill_no: { value: null, confidence: 0 },
  currency: { value: "BBD", confidence: 1 }, payment_status: { value: null, confidence: 0 }, payment_method: { value: null, confidence: 0 },
  subtotal: { value: null, confidence: 0 }, vat: { value: null, confidence: 0 }, total: { value: null, confidence: 0 },
  suggested_category: { value: null, confidence: 0 }, lines: [], notes: null,
};

/** The entry as it stands: the business's corrected version, else the latest reading. */
export async function currentExtraction(db: Database, doc: Document): Promise<Extraction | null> {
  if (doc.entry) return doc.entry as Extraction;
  const [run] = await db
    .select({ result: extractions.result })
    .from(extractions)
    .where(and(eq(extractions.documentId, doc.id), isNotNull(extractions.result)))
    .orderBy(desc(extractions.createdAt))
    .limit(1);
  return (run?.result as Extraction | undefined) ?? null;
}

/**
 * The business's own people can correct their entries. Clerra staff can too, but only for a
 * business that has outsourced review to Clerra (managed review); their changes are logged as theirs.
 */
async function canEdit(db: Database, user: User, doc: Document) {
  if (!isStaffRole(user.role)) return user.clientId === doc.clientId;
  const [c] = await db.select({ managed: clients.managedReview }).from(clients).where(eq(clients.id, doc.clientId));
  return c?.managed === true;
}

/**
 * Save the business's corrections to an entry (POR-05). What they enter counts as confirmed;
 * the checks run again on it, so the flags show what's still wrong. The model's readings are
 * kept unchanged (AUD-02), and the change is in the audit log. Works for a receipt that couldn't
 * be read too: the business can fill it in by hand.
 */
export async function updateEntry(db: Database, user: User, id: string, input: EntryEdit): Promise<Document> {
  const edit = EntryEdit.parse(input);
  const [doc] = await db.select().from(documents).where(and(eq(documents.id, id), isNull(documents.deletedAt)));
  if (!doc || !canSeeClient(user, doc.clientId) || !(await canEdit(db, user, doc))) throw new Forbidden();
  if (doc.status === "received" || doc.status === "reading") throw new UploadError("This receipt is still being read. Try again in a moment.");
  const before = (await currentExtraction(db, doc)) ?? BLANK;
  const sure = <T,>(value: T | null) => ({ value: value === "" ? null : value, confidence: 1 });
  const entry: Extraction = {
    ...before,
    is_receipt: true,
    supplier: sure(edit.supplier),
    date: edit.noDate ? { value: null, confidence: 1 } : edit.date ? sure(edit.date) : { value: null, confidence: 0 },
    bill_no: sure(edit.billNo),
    suggested_category: sure(edit.category),
    payment_status: sure(edit.paymentStatus),
    subtotal: sure(edit.subtotal),
    vat: sure(edit.vat),
    total: sure(edit.total),
    lines: edit.lines
      .filter((l) => l.description || l.amount !== null)
      .map((l, i): Line => {
        const old = before.lines[i];
        return {
          description: l.description,
          quantity: l.quantity,
          unit: old?.unit ?? null,
          unit_price: old && old.amount === l.amount && old.quantity === l.quantity ? old.unit_price : null,
          amount: l.amount,
          tax_code: old?.tax_code ?? null,
          tax_amount: old && old.amount === l.amount ? old.tax_amount : null,
          confidence: 1,
          plain: old && old.description === l.description ? (old.plain ?? null) : null,
          account: old?.account ?? null,
          // Keep each item's own unit when the receipt is split (ADM-09).
          ...(old?.custom ? { custom: old.custom } : {}),
        };
      }),
  };
  // EXP-05: the account as the business's chart names it; one that isn't in the chart shows in red.
  const chart = await chartOf(db, doc.clientId);
  if (chart.length) Object.assign(entry, applyAccounts(entry, chart, null));
  const flags = checksForEntry(entry, doc.createdAt);
  await applyReading(db, doc, entry, flags);
  const now = new Date();
  const [saved] = await db
    .update(documents)
    .set({ entry, editedAt: now, editedBy: user.id, reviewedAt: null, reviewedBy: null, status: "checking", error: null })
    .where(eq(documents.id, id))
    .returning();
  await audit(db, { userId: user.id, clientId: doc.clientId, objectType: "document", objectId: id, action: "edit", oldValue: before, newValue: entry });
  await learnFromCorrection(db, user, doc, before, entry);
  return saved;
}

/** The business says an entry that was flagged looks right: it stops needing a look. */
/**
 * Change one field of an entry from the statement, or confirm it as it is (no value given).
 * Only that field becomes certain; the rest keep how sure the reading was, and the checks run again
 * (POR-05). The original reading is kept (AUD-02) and every change is in the audit log.
 */
const HEADER_KEY = { supplier: "supplier", date: "date", billNo: "bill_no", category: "suggested_category", paymentStatus: "payment_status", subtotal: "subtotal", vat: "vat", total: "total" } as const;
export const FieldChange = z.object({
  field: z.enum(["supplier", "date", "billNo", "category", "paymentStatus", "subtotal", "vat", "total", "lineDescription", "lineAmount", "lineAccount", "custom", "lineCustom"]),
  line: z.number().int().min(0).max(299).optional(),
  /** For a custom field (ADM-08): which one. */
  key: z.string().max(40).optional(),
  /** Leave out to confirm the value as it is. */
  value: z.union([z.string().max(300), z.number().finite(), z.null()]).optional(),
  /** For the date: the receipt shows no date. */
  noDate: z.boolean().optional(),
});
export type FieldChange = z.input<typeof FieldChange>;

export async function changeEntryField(db: Database, user: User, id: string, input: FieldChange): Promise<Document> {
  const c = FieldChange.parse(input);
  const [doc] = await db.select().from(documents).where(and(eq(documents.id, id), isNull(documents.deletedAt)));
  if (!doc || !canSeeClient(user, doc.clientId) || !(await canEdit(db, user, doc))) throw new Forbidden();
  if (doc.status === "received" || doc.status === "reading") throw new UploadError("This receipt is still being read. Try again in a moment.");
  const before = (await currentExtraction(db, doc)) ?? BLANK;
  const entry: Extraction & { confirmed?: string[] } = structuredClone({ ...before, is_receipt: true });
  const confirmed = new Set(confirmedFields(before));
  const confirm = c.value === undefined && !c.noDate;
  const text = (v: unknown) => (typeof v === "string" ? v.trim() || null : null);
  const money = (v: unknown) => {
    if (v === null || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/[$,\s]/g, ""));
    if (!Number.isFinite(n)) throw new UploadError("Enter an amount, like 12.50.");
    return Math.round(n * 100) / 100;
  };

  const chart = c.field === "category" || c.field === "lineAccount" ? await chartOf(db, doc.clientId) : [];
  // EXP-05: an account typed or picked is stored exactly as the chart names it.
  const inChart = (v: unknown) => {
    const t = text(v);
    if (t === null || !chart.length) return t;
    const name = chartName(t, chart);
    if (!name) throw new UploadError("Pick an account from your chart of accounts.");
    return name;
  };
  if (c.field === "custom") {
    // ADM-08: a value from the business's list (in the list's spelling), or any text if it has none.
    const def = (await customFieldsOf(db, doc.clientId)).find((f) => f.key === c.key);
    if (!def) throw new UploadError("That field isn't set up for this business any more.");
    const current = (doc.custom ?? {})[def.key] ?? null;
    let value: string | null = current;
    if (!confirm) {
      const typed = text(c.value);
      value = typed === null ? null : canonicalValue(def, typed);
      if (typed !== null && value === null) throw new UploadError(`Choose a ${def.label.toLowerCase()} from the list.`);
    } else if (value === null) throw new UploadError(`There's no ${def.label.toLowerCase()} to confirm yet. Add it.`);
    entry.custom = { ...(entry.custom ?? {}), [def.key]: { value, confidence: 1 } };
    // One value for the whole receipt again: the items stop carrying their own (ADM-09).
    entry.lines = entry.lines.map((l) => {
      if (!l.custom || !(def.key in l.custom)) return l;
      const { [def.key]: _drop, ...rest } = l.custom;
      return { ...l, custom: Object.keys(rest).length ? rest : undefined };
    });
  } else if (c.field === "lineCustom") {
    // ADM-09: one receipt covering several units. The first time, every item takes the receipt's
    // current value, so each then carries its own; then this item gets the new one.
    const def = (await customFieldsOf(db, doc.clientId)).find((f) => f.key === c.key);
    if (!def) throw new UploadError("That field isn't set up for this business any more.");
    const i = c.line ?? -1;
    if (!entry.lines[i]) throw new UploadError("That item isn't on this bill any more.");
    const typed = text(c.value);
    const value = typed === null ? null : canonicalValue(def, typed);
    if (typed !== null && value === null) throw new UploadError(`Choose a ${def.label.toLowerCase()} from the list.`);
    const whole = isSplit(entry.lines, def.key) ? null : ((doc.custom ?? {})[def.key] ?? null);
    entry.lines = entry.lines.map((l, k) => ({
      ...l,
      custom: { ...(l.custom ?? {}), [def.key]: k === i ? value : l.custom && def.key in l.custom ? l.custom[def.key] : whole },
    }));
  } else if (c.field === "lineDescription" || c.field === "lineAmount" || c.field === "lineAccount") {
    const i = c.line ?? -1;
    const line = entry.lines[i];
    if (!line) throw new UploadError("That item isn't on this receipt any more.");
    // The plain description is what people see and change; the text as printed is kept.
    if (c.field === "lineDescription" && !confirm) line.plain = text(c.value) ?? "";
    if (c.field === "lineAccount" && !confirm) {
      const a = inChart(c.value);
      line.account = a && a !== entry.suggested_category.value ? a : null;
    }
    if (c.field === "lineAmount" && !confirm) {
      const amount = money(c.value);
      if (amount !== line.amount) { line.amount = amount; line.unit_price = null; line.tax_amount = null; }
    }
    line.confidence = 1;
    confirmed.add(`lines.${i}`);
  } else {
    const key = HEADER_KEY[c.field];
    let value: unknown = entry[key].value;
    if (c.field === "date") {
      if (c.noDate) value = null;
      else if (!confirm) {
        value = text(c.value);
        if (value !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) throw new UploadError("Enter the date.");
      } else if (value === null) throw new UploadError("Enter the date, or choose No date.");
    } else if (c.field === "subtotal" || c.field === "vat" || c.field === "total") {
      if (!confirm) value = money(c.value);
    } else if (c.field === "paymentStatus") {
      if (!confirm) value = c.value === "paid" || c.value === "unpaid" ? c.value : null;
    } else if (c.field === "category") {
      value = inChart(confirm ? value : c.value);
      if (chart.length) entry.account_status = "matched";
    } else if (!confirm) value = text(c.value);
    if (confirm && value === null && c.field !== "date") throw new UploadError("There's nothing to confirm yet. Fill it in.");
    (entry[key] as { value: unknown; confidence: number }) = { value, confidence: 1 };
    confirmed.add(key);
  }
  entry.confirmed = [...confirmed];
  const flags = checksForEntry(entry, doc.createdAt);
  await applyReading(db, doc, entry, flags);
  const [saved] = await db
    .update(documents)
    .set({ entry, editedAt: new Date(), editedBy: user.id, reviewedAt: null, reviewedBy: null, status: "checking", error: null })
    .where(eq(documents.id, id))
    .returning();
  await audit(db, { userId: user.id, clientId: doc.clientId, objectType: "document", objectId: id, action: confirm ? "confirm_field" : "edit_field", oldValue: before, newValue: { field: c.field, line: c.line ?? null, key: c.key ?? null, value: c.value ?? null, noDate: c.noDate ?? false } });
  if (!confirm) await learnFromCorrection(db, user, doc, before, entry);
  return saved;
}

export async function markLooksRight(db: Database, user: User, id: string) {
  const [doc] = await db.select().from(documents).where(and(eq(documents.id, id), isNull(documents.deletedAt)));
  if (!doc || !canSeeClient(user, doc.clientId) || !(await canEdit(db, user, doc))) throw new Forbidden();
  if (doc.status !== "checking") return;
  await db.update(documents).set({ reviewedAt: new Date(), reviewedBy: user.id }).where(eq(documents.id, id));
  await audit(db, { userId: user.id, clientId: doc.clientId, objectType: "document", objectId: id, action: "looks_right", newValue: attentionFlags(doc).map((f) => f.code) });
}

/** Bring back a receipt the business deleted. Admins only. */
export async function restoreDocument(db: Database, user: User, id: string) {
  if (user.role !== "admin") throw new Forbidden();
  const [doc] = await db.select().from(documents).where(eq(documents.id, id));
  if (!doc?.deletedAt) return;
  await db.update(documents).set({ deletedAt: null, deletedBy: null }).where(eq(documents.id, id));
  await audit(db, { userId: user.id, clientId: doc.clientId, objectType: "document", objectId: id, action: "restore" });
}

/**
 * Give documents that couldn't be read a second chance after the reader improves (EXT-03). First,
 * the saved replies are read again with the current reader, without calling the model: one that
 * now reads is saved as a new extraction (the earlier ones are kept, AUD-02). If none reads, the
 * document gets one more attempt with the model. Runs once per document per CHECKS_VERSION.
 */
export async function salvageFailed(db: Database, limit = 20) {
  const rows = await db
    .select()
    .from(documents)
    .where(and(eq(documents.status, "failed"), lt(documents.checksVersion, CHECKS_VERSION), isNull(documents.deletedAt), isNull(documents.entry)))
    .limit(limit);
  let read = 0;
  for (const doc of rows) {
    const runs = await db.select().from(extractions).where(eq(extractions.documentId, doc.id)).orderBy(desc(extractions.createdAt));
    let saved = false;
    for (const run of runs) {
      for (const text of [...(run.raw ?? [])].reverse()) {
        const parsed = parseExtraction(text);
        if (!parsed.ok) continue;
        const { extraction, inferred, flags } = finishExtraction(parsed.data, doc.createdAt);
        await db.insert(extractions).values({
          documentId: doc.id, clientId: doc.clientId, provider: run.provider, model: run.model, promptVersion: run.promptVersion,
          raw: [text], result: extraction, inferred, flags, error: null, inputTokens: 0, outputTokens: 0, costUsd: "0", ms: 0,
        });
        await applyReading(db, doc, extraction, flags);
        saved = true;
        read++;
        break;
      }
      if (saved) break;
    }
    if (!saved) {
      await db
        .update(documents)
        .set({ status: "received", attempts: MAX_ATTEMPTS - 1, checksVersion: CHECKS_VERSION, error: "Trying again with the improved reader." })
        .where(eq(documents.id, doc.id));
    }
  }
  return read;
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
  OLD_DATE: () => "The date is more than a year ago. Check the year.",
  SUPPLIER_GUESS: () => "Check the supplier: we matched it from your earlier receipts.",
  ACCOUNT_NOT_IN_CHART: () => "Choose an account from your chart of accounts.",
};
const FIELD_NAMES: Record<string, string> = { supplier: "supplier", date: "date", total: "total", subtotal: "subtotal", vat: "VAT", bill_no: "bill number", currency: "currency" };
const fieldName = (f?: string) => (f && FIELD_NAMES[f]) || "detail";

export const plainFlag = (f: DocFlag) => (PLAIN[f.code] ?? (() => f.message))(f);
const MISMATCH = new Set(["TOTAL_MISMATCH", "LINES_MISMATCH", "VAT_RATE"]);
const MINOR_FIELDS = /^(lines\.\d+|bill_no|subtotal|vat)$/;

/**
 * Flags the owner needs to act on. Worked-out VAT is only a note. So are cautions that don't
 * matter while the amounts add up: a line, bill number, subtotal or VAT read with lower
 * confidence, or a handwritten receipt. Missing or unclear supplier, date or total, amounts that
 * don't add up, duplicates and odd dates always need a look. Staff still see every flag.
 */
export const attentionFlags = (d: Pick<Document, "flags">) => {
  const flags = d.flags ?? [];
  const reconciles = !flags.some((f) => MISMATCH.has(f.code));
  return flags.filter((f) => {
    if (NOTE_ONLY.has(f.code)) return false;
    if (reconciles && f.code === "HANDWRITTEN") return false;
    if (reconciles && f.code === "LOW_CONFIDENCE" && f.field && MINOR_FIELDS.test(f.field)) return false;
    return true;
  });
};

export type EntryStatus = { label: string; tone: "muted" | "warn" | "ok" | "error" | "info"; reasons: string[] };

/** Where an entry is up to, for the business owner. Entries appear in their table as soon as they're read. */
export function entryStatus(d: Pick<Document, "status" | "flags"> & { reviewedAt?: Date | null; exportedAt?: Date | null; editedAt?: Date | null }): EntryStatus {
  if (d.status === "received" || d.status === "reading") return { label: "Processing", tone: "muted", reasons: [] };
  if (d.status === "failed") return { label: "Couldn't read", tone: "error", reasons: ["We couldn't read this one. Fill it in, or we'll look at it."] };
  const reasons = d.reviewedAt ? [] : [...new Set(attentionFlags(d).map(plainFlag))];
  if (reasons.length) return { label: "Needs attention", tone: "error", reasons };
  // Exported, unless it was changed afterwards: then it's ready to export again (EXP-04).
  if (d.exportedAt && !(d.editedAt && d.editedAt > d.exportedAt)) return { label: "Exported", tone: "info", reasons: [] };
  return { label: "Ready", tone: "ok", reasons: [] };
}

export type EntryLine = {
  /** Exactly as printed. */
  description: string;
  /** What a person would say: "3 packs lettuce" (POR-04). */
  plain: string;
  /** This line's own account when it differs from the bill's (EXP-05). */
  account: string | null;
  quantity: number | null;
  amount: number | null;
  taxCode: string | null;
  taxAmount: number | null;
  confidence: number;
  /** This line's own custom field values when the receipt is split across units (ADM-09). */
  custom: Record<string, string | null>;
};
export type Entry = Document & {
  /** Corrected or confirmed by Clerra staff (outsourced review). */
  byClerra: boolean;
  /** Other charges after VAT, such as an empties deposit (LIN-07). */
  adjustments: { description: string; amount: number; kind: string }[];
  lines: EntryLine[];
  noDate: boolean;
};

/** Which entry fields each kind of check is about, for confirming a check field by field. */
const FLAG_FIELDS: Record<string, (field?: string) => string[]> = {
  LOW_CONFIDENCE: (field) => (field ? [field] : []),
  SUPPLIER_GUESS: () => ["supplier"],
  TOTAL_MISMATCH: () => ["subtotal", "vat", "total"],
  LINES_MISMATCH: () => ["total"],
  VAT_RATE: () => ["vat"],
  FUTURE_DATE: () => ["date"],
  OLD_DATE: () => ["date"],
  HANDWRITTEN: () => ["date", "total"],
};
/** Fields the business has checked and confirmed in the statement (kept with their corrected entry). */
export const confirmedFields = (e: Extraction | null | undefined): string[] => ((e as { confirmed?: string[] } | null)?.confirmed ?? []);

/** The business confirmed the receipt shows no date: stored as date null with confidence 1. */
export const confirmedNoDate = (e: Extraction | null | undefined) => !!e && e.date.value === null && e.date.confidence === 1;

/** The checks for an entry the business edited: a date they confirmed isn't on the receipt isn't "missing". */
export function checksForEntry(entry: Extraction, today: Date) {
  const flags = runChecks(entry, today);
  const confirmed = new Set(confirmedFields(entry));
  return flags.filter((f) => {
    if (f.code === "MISSING_FIELD") return !(f.field === "date" && confirmedNoDate(entry));
    // A warning the business has confirmed, field by field, no longer needs attention.
    const about = FLAG_FIELDS[f.code]?.(f.field) ?? [];
    return !(about.length && about.every((k) => confirmed.has(k)));
  });
}

/**
 * A business's entries: each read document with its line items from the latest reading, newest
 * receipt date first (POR-04, POR-07). Optional filters: a month (YYYY-MM) and a search across
 * supplier, bill number, file name and total.
 */
/**
 * Background re-check (NFR-01): readings checked by an older version of the checks, a batch at a
 * time, one business at a time, so page visits rarely have to. Returns how many were done.
 */
export async function recheckStale(db: Database, limit = 100): Promise<number> {
  const stale = await db
    .select()
    .from(documents)
    .where(and(eq(documents.status, "checking"), lt(documents.checksVersion, CHECKS_VERSION), isNull(documents.deletedAt)))
    .orderBy(documents.createdAt)
    .limit(limit);
  const byClient = new Map<string, Document[]>();
  for (const d of stale) byClient.set(d.clientId, [...(byClient.get(d.clientId) ?? []), d]);
  let done = 0;
  for (const [clientId, docs] of byClient) {
    const ctx = await supplierContext(db, clientId).catch(() => undefined);
    for (const d of docs) {
      try {
        await recheckDocument(db, d, ctx);
      } catch (e) {
        console.error(`[recheck] ${d.id} kept its earlier checks:`, errorText(e));
        await db.update(documents).set({ checksVersion: CHECKS_VERSION }).where(eq(documents.id, d.id)).catch(() => undefined);
      }
      done++;
    }
  }
  return done;
}

/** How many of a business's entries need attention, without loading its statement (ADM-06). */
export async function attentionCount(db: Database, user: User, clientId: string): Promise<number> {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  const rows = await db
    .select({ status: documents.status, flags: documents.flags, reviewedAt: documents.reviewedAt })
    .from(documents)
    .where(and(eq(documents.clientId, clientId), isNull(documents.deletedAt), inArray(documents.status, ["checking", "failed"])));
  return rows.filter((d) => ["Needs attention", "Couldn't read"].includes(entryStatus(d as never).label)).length;
}

export async function listEntries(db: Database, user: User, clientId: string, opts: { month?: string; q?: string; limit?: number } = {}): Promise<Entry[]> {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  let docs = await db
    .select()
    .from(documents)
    .where(and(eq(documents.clientId, clientId), isNull(documents.deletedAt)))
    .orderBy(desc(documents.createdAt))
    .limit(opts.limit ?? 1000);
  // Readings checked by an older version of the checks are re-checked (oldest first, so duplicates point back in time).
  // Never let this hold up the page (NFR-01): the business's history is loaded once for all of
  // them, each gets a few seconds' share at most, and whatever isn't done is picked up on the next
  // visit. A document that can't be re-checked keeps its earlier checks.
  const stale = docs.filter((d) => d.status === "checking" && d.checksVersion < CHECKS_VERSION).reverse();
  if (stale.length) {
    const started = Date.now();
    const ctx = await supplierContext(db, clientId).catch((e) => {
      console.error("[recheck] history not loaded:", errorText(e));
      return undefined;
    });
    for (const d of stale) {
      if (Date.now() - started > RECHECK_BUDGET_MS) break;
      try {
        const patch = await recheckDocument(db, d, ctx);
        if (patch) Object.assign(d, patch);
      } catch (e) {
        console.error(`[recheck] ${d.id} kept its earlier checks:`, errorText(e));
        await db.update(documents).set({ checksVersion: CHECKS_VERSION }).where(eq(documents.id, d.id)).catch(() => undefined);
      }
    }
  }
  // Only entries nobody has changed need their reading (changed ones carry their own), and only
  // the newest reading of each (NFR-01): one row per document, not every reading ever made.
  const ids = docs.filter((d) => d.status === "checking" && !d.entry).map((d) => d.id);
  const latest = new Map<string, Extraction>();
  for (let i = 0; i < ids.length; i += 500) {
    const runs = await db
      .selectDistinctOn([extractions.documentId], { documentId: extractions.documentId, result: extractions.result })
      .from(extractions)
      .where(and(inArray(extractions.documentId, ids.slice(i, i + 500)), isNotNull(extractions.result)))
      .orderBy(extractions.documentId, desc(extractions.createdAt));
    for (const r of runs) latest.set(r.documentId, r.result as Extraction);
  }
  // Fill the newer summary columns for entries read before they existed.
  for (const d of docs) {
    const e = (d.entry as Extraction | null) ?? latest.get(d.id);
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
  const byClerra = new Set<string>();
  const who = [...new Set(docs.flatMap((d) => [d.editedBy, d.reviewedBy]).filter((v): v is string => !!v))];
  if (who.length) for (const u of await db.select({ id: users.id, role: users.role }).from(users).where(inArray(users.id, who))) if (isStaffRole(u.role)) byClerra.add(u.id);
  return docs.map((d) => ({
    ...d,
    byClerra: (!!d.editedBy && byClerra.has(d.editedBy)) || (!!d.reviewedBy && byClerra.has(d.reviewedBy)),
    noDate: confirmedNoDate(d.entry as Extraction | null),
    adjustments: (((d.entry as Extraction | null) ?? latest.get(d.id))?.adjustments ?? []).map((a) => ({ description: a.description, amount: a.amount, kind: a.kind })),
    lines: (((d.entry as Extraction | null) ?? latest.get(d.id))?.lines ?? []).map((l) => ({ description: l.description, plain: plainLine(l), account: l.account ?? null, quantity: l.quantity, amount: l.amount, taxCode: l.tax_code, taxAmount: l.tax_amount, confidence: l.confidence, custom: l.custom ?? {} })),
  }));
}

/** Months that have entries, newest first, for the month filter. */
export function entryMonths(entries: Pick<Document, "docDate" | "createdAt">[]) {
  return [...new Set(entries.map((d) => (d.docDate ?? d.createdAt.toISOString()).slice(0, 7)))].filter((m) => /^\d{4}-\d{2}$/.test(m)).sort().reverse();
}
