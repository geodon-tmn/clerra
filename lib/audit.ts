import type { Database } from "@/db";
import { auditLog } from "@/db/schema";

/** Record a change: who, what, and before and after (AUD-01). */
export async function audit(
  db: Database,
  entry: { userId: string | null; clientId?: string | null; objectType: string; objectId?: string | null; action: string; oldValue?: unknown; newValue?: unknown },
) {
  await db.insert(auditLog).values({
    userId: entry.userId,
    clientId: entry.clientId ?? null,
    objectType: entry.objectType,
    objectId: entry.objectId ?? null,
    action: entry.action,
    oldValue: entry.oldValue ?? null,
    newValue: entry.newValue ?? null,
  });
}
