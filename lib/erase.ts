import { and, eq, inArray, isNotNull, lt, or, sql } from "drizzle-orm";
import { errorText } from "./errors";
import type { Database } from "@/db";
import { auditLog, clients, documents, extractions, leads, users, type User } from "@/db/schema";
import { audit } from "./audit";
import { fileStore } from "./files";
import { LEGAL } from "./legal";

/**
 * Permanent erasure (WEB-05), for the Barbados Data Protection Act: when a business asks for its
 * data to be erased, and LEGAL.closedAccountDays after an account closes.
 *
 * This is the one exception to "never overwrite or delete an original" (AUD-02): erasure takes
 * the original file, its previews, every reading and the entry, and blanks the before-and-after
 * values in the audit log so no copy of the content is left. The audit log keeps a bare record
 * that an erasure happened (who, when, how many), with no content.
 */

export class EraseError extends Error {}

const PREVIEW_WIDTHS = [320, 1400];

function mustBeAdmin(user: User) {
  if (user.role !== "admin") throw new EraseError("Only an admin can erase data permanently.");
}

/** Remove the files, readings and rows for these documents, and blank their audit details. */
async function eraseDocumentRows(db: Database, docs: { id: string; storageKey: string }[]) {
  if (!docs.length) return;
  const store = fileStore();
  for (const d of docs) {
    // Files first: if one can't be removed, stop before the record of it is gone, so it can be retried.
    await store.remove(d.storageKey);
    for (const w of PREVIEW_WIDTHS) await store.remove(`previews/${d.id}-${w}.jpg`);
  }
  const ids = docs.map((d) => d.id);
  await db.delete(extractions).where(inArray(extractions.documentId, ids));
  await db.update(auditLog).set({ oldValue: null, newValue: null }).where(and(eq(auditLog.objectType, "document"), inArray(auditLog.objectId, ids)));
  await db.delete(documents).where(inArray(documents.id, ids));
}

/**
 * Erase documents permanently, at the business's request. An admin only, and only documents the
 * business has already deleted, so nothing in use disappears by mistake.
 */
export async function eraseDocuments(db: Database, user: User, ids: string[], reason: string) {
  mustBeAdmin(user);
  if (!reason.trim()) throw new EraseError("Say why it's being erased.");
  const rows = await db.select({ id: documents.id, clientId: documents.clientId, storageKey: documents.storageKey, deletedAt: documents.deletedAt }).from(documents).where(inArray(documents.id, [...new Set(ids)]));
  if (rows.some((r) => !r.deletedAt)) throw new EraseError("Delete the document first; only deleted documents can be erased.");
  await eraseDocumentRows(db, rows);
  for (const r of rows) await audit(db, { userId: user.id, clientId: r.clientId, objectType: "document", objectId: r.id, action: "erase", newValue: { reason: reason.trim() } });
  return rows.length;
}

/** Everything a business has, erased; the business itself and its people removed. */
async function eraseClientData(db: Database, clientId: string, actorId: string | null, reason: string) {
  const docs = await db.select({ id: documents.id, storageKey: documents.storageKey }).from(documents).where(eq(documents.clientId, clientId));
  // In batches, so a very large business doesn't make one huge statement.
  for (let i = 0; i < docs.length; i += 200) await eraseDocumentRows(db, docs.slice(i, i + 200));
  const people = await db.select({ id: users.id }).from(users).where(eq(users.clientId, clientId));
  // Sign-up requests that led to this business hold the owner's contact details.
  await db.delete(leads).where(eq(leads.clientId, clientId));
  // Blank every audit detail for the business (names, entries, lists); keep the bare records.
  await db.update(auditLog).set({ oldValue: null, newValue: null }).where(eq(auditLog.clientId, clientId));
  // People, sessions, suppliers, accounts, tax codes, exports and lessons go with the business.
  await db.delete(clients).where(eq(clients.id, clientId));
  await audit(db, { userId: actorId, clientId, objectType: "client", objectId: clientId, action: "erase", newValue: { documents: docs.length, people: people.length, reason } });
  return { documents: docs.length, people: people.length };
}

/** Erase a business now, at its request. An admin only, confirming the business's name. */
export async function eraseClient(db: Database, user: User, clientId: string, confirmName: string, reason: string) {
  mustBeAdmin(user);
  const [c] = await db.select().from(clients).where(eq(clients.id, clientId));
  if (!c) throw new EraseError("That business doesn't exist.");
  if (confirmName.trim().toLowerCase() !== c.name.trim().toLowerCase()) throw new EraseError(`Type the business name, ${c.name}, to confirm.`);
  if (!reason.trim()) throw new EraseError("Say why it's being erased.");
  return eraseClientData(db, clientId, user.id, reason.trim());
}

/**
 * Close a business's account: it's paused, people can still sign in to download their exports,
 * and everything is erased after LEGAL.closedAccountDays. Reopening stops the countdown.
 */
export async function closeClient(db: Database, user: User, clientId: string) {
  mustBeAdmin(user);
  const [c] = await db.update(clients).set({ closedAt: new Date(), status: "paused" }).where(and(eq(clients.id, clientId), sql`${clients.closedAt} is null`)).returning();
  if (c) await audit(db, { userId: user.id, clientId, objectType: "client", objectId: clientId, action: "close" });
  return c;
}

export async function reopenClient(db: Database, user: User, clientId: string) {
  mustBeAdmin(user);
  const [c] = await db.update(clients).set({ closedAt: null }).where(eq(clients.id, clientId)).returning();
  if (c) await audit(db, { userId: user.id, clientId, objectType: "client", objectId: clientId, action: "reopen" });
  return c;
}

/** When a closed account's data will be erased. */
export const eraseDate = (closedAt: Date) => new Date(closedAt.getTime() + LEGAL.closedAccountDays * 86_400_000);

/**
 * The daily clean-up: erase accounts closed more than LEGAL.closedAccountDays ago, and sign-up
 * requests that never became an account after LEGAL.leadMonths. Safe to run any number of times.
 */
export async function eraseExpired(db: Database, now = new Date()) {
  const cutoff = new Date(now.getTime() - LEGAL.closedAccountDays * 86_400_000);
  const due = await db.select({ id: clients.id }).from(clients).where(and(isNotNull(clients.closedAt), lt(clients.closedAt, cutoff)));
  let erased = 0;
  for (const c of due) {
    try {
      await eraseClientData(db, c.id, null, `Account closed more than ${LEGAL.closedAccountDays} days ago`);
      erased++;
    } catch (e) {
      console.error(`[erase] business ${c.id} not erased yet:`, errorText(e));
    }
  }
  const leadCutoff = new Date(now);
  leadCutoff.setMonth(leadCutoff.getMonth() - LEGAL.leadMonths);
  const old = await db
    .delete(leads)
    .where(and(lt(leads.updatedAt, leadCutoff), or(sql`${leads.clientId} is null`, eq(leads.status, "closed"))))
    .returning({ id: leads.id });
  return { businesses: erased, signups: old.length };
}
