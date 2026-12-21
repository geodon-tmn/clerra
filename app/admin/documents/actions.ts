"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { deleteDocuments, restoreDocument, retryDocument } from "@/lib/documents";
import { enqueue } from "@/lib/jobs";

export async function retry(id: string) {
  const user = await requireUser(["admin", "reviewer"]);
  await retryDocument(await getDb(), user, id);
  enqueue(id);
  redirect(`/admin/documents/${id}?ok=${encodeURIComponent("Queued to be read again.")}`);
}

/** Remove a document sent by mistake (not a receipt, wrong business). Hidden, not erased: it can be restored. */
export async function remove(id: string) {
  const user = await requireUser(["admin"]);
  await deleteDocuments(await getDb(), user, [id]);
  redirect(`/admin/documents/${id}?ok=${encodeURIComponent("Deleted. It's hidden from the business and left out of exports. Restore brings it back.")}`);
}

export async function restore(id: string) {
  const user = await requireUser(["admin"]);
  await restoreDocument(await getDb(), user, id);
  redirect(`/admin/documents/${id}?ok=${encodeURIComponent("Restored. It's back in the business's receipts.")}`);
}
