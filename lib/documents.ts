import { randomUUID } from "node:crypto";
import { and, desc, eq, ne, sql } from "drizzle-orm";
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

const summaryOf = (e: Extraction): Summary & { currency: string | null } => ({
  supplierName: e.supplier.value,
  billNo: e.bill_no.value,
  docDate: e.date.value,
  total: e.total.value,
  currency: e.currency.value,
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
      total: summary.total === null ? null : summary.total.toFixed(2),
      currency: summary.currency,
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

/** What the owner sees for each status: plain words (NFR-13). */
export const STATUS_WORDS: Record<Document["status"], { label: string; tone: "muted" | "warn" | "ok" | "error" }> = {
  received: { label: "Received", tone: "muted" },
  reading: { label: "Reading", tone: "muted" },
  checking: { label: "Being checked", tone: "warn" },
  failed: { label: "Couldn't read", tone: "error" },
};
