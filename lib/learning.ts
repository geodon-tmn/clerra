import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { errorText } from "./errors";
import type { Database } from "@/db";
import { clients, supplierLessons, type SupplierLesson, type User } from "@/db/schema";
import { audit } from "./audit";
import { canSeeClient, isStaffRole } from "./auth/core";
import { Forbidden } from "./clients";
import { lessonsFrom, supplierKey, textKey, type Lesson } from "./extract/lessons";
import type { Extraction } from "./extract/schema";

/**
 * Save what a correction teaches (EXT-09). Called after the business (or Clerra, for outsourced
 * review) changes an entry. The same lesson again counts once more and takes the latest correction.
 * Never fails the edit: learning is best-effort.
 */
export async function learnFromCorrection(db: Database, user: User, doc: { id: string; clientId: string }, before: Extraction, after: Extraction) {
  try {
    for (const l of lessonsFrom(before, after)) {
      await db
        .insert(supplierLessons)
        .values({
          clientId: doc.clientId,
          supplierName: l.supplierName,
          supplierKey: supplierKey(l.supplierName),
          kind: l.kind,
          printed: l.printed,
          printedKey: textKey(l.printed),
          readValue: l.readValue ?? null,
          corrected: l.corrected,
          documentId: doc.id,
          createdBy: user.id,
        })
        .onConflictDoUpdate({
          target: [supplierLessons.clientId, supplierLessons.supplierKey, supplierLessons.kind, supplierLessons.printedKey],
          set: {
            supplierName: l.supplierName,
            printed: l.printed,
            readValue: l.readValue ?? null,
            corrected: l.corrected,
            documentId: doc.id,
            createdBy: user.id,
            times: sql`${supplierLessons.times} + 1`,
            removedAt: null,
            removedBy: null,
            updatedAt: new Date(),
          },
        });
    }
  } catch (e) {
    console.error("[learning] correction not saved as a lesson:", errorText(e));
  }
}

/** The business's lessons in use, newest first. */
export async function activeLessons(db: Database, clientId: string, limit = 500): Promise<(Lesson & { id: string })[]> {
  const rows = await db
    .select()
    .from(supplierLessons)
    .where(and(eq(supplierLessons.clientId, clientId), isNull(supplierLessons.removedAt)))
    .orderBy(desc(supplierLessons.updatedAt))
    .limit(limit);
  return rows.map(toLesson);
}

const toLesson = (r: SupplierLesson) => ({ id: r.id, supplierName: r.supplierName, kind: r.kind, printed: r.printed, readValue: r.readValue, corrected: r.corrected, times: r.times });

/** Lessons for the Learned page, with when each was last taught. */
export async function listLessons(db: Database, user: User, clientId: string) {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  return db
    .select()
    .from(supplierLessons)
    .where(and(eq(supplierLessons.clientId, clientId), isNull(supplierLessons.removedAt)))
    .orderBy(supplierLessons.supplierName, desc(supplierLessons.updatedAt));
}

/**
 * Stop using a lesson. The business's owner can, and Clerra for a business that outsourced review.
 * It's marked removed rather than deleted, and logged (AUD-01). Correcting the same thing again
 * brings it back.
 */
export async function removeLesson(db: Database, user: User, id: string) {
  const [row] = await db.select().from(supplierLessons).where(eq(supplierLessons.id, id));
  if (!row || !canSeeClient(user, row.clientId)) throw new Forbidden();
  if (isStaffRole(user.role)) {
    const [c] = await db.select({ managed: clients.managedReview }).from(clients).where(eq(clients.id, row.clientId));
    if (!c?.managed && user.role !== "admin") throw new Forbidden();
  } else if (user.role !== "owner" || user.clientId !== row.clientId) throw new Forbidden();
  if (row.removedAt) return;
  await db.update(supplierLessons).set({ removedAt: new Date(), removedBy: user.id }).where(eq(supplierLessons.id, id));
  await audit(db, { userId: user.id, clientId: row.clientId, objectType: "supplier_lesson", objectId: id, action: "remove", oldValue: toLesson(row) });
}
