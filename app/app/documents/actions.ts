"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { Forbidden } from "@/lib/clients";
import { deleteDocuments } from "@/lib/documents";

/** Delete receipts from the business's table (POR-07). The originals are kept by Clerra. */
export async function deleteReceipts(ids: string[]): Promise<{ deleted: number; error?: string }> {
  const user = await requireUser(["owner", "staff", "admin"]);
  try {
    const deleted = await deleteDocuments(await getDb(), user, Array.isArray(ids) ? ids.map(String) : []);
    revalidatePath("/app");
    revalidatePath("/app/documents");
    return { deleted };
  } catch (e) {
    if (e instanceof Forbidden) return { deleted: 0, error: "You can only delete receipts you sent. Ask the owner to delete the others." };
    throw e;
  }
}

export type SaveResult = { ok: boolean; error?: string; fieldErrors?: Record<string, string> };

/** Save the business's corrections to an entry (POR-05). */
export async function saveEntry(id: string, edit: unknown): Promise<SaveResult> {
  const { EntryEdit, updateEntry } = await import("@/lib/documents");
  const user = await requireUser(["owner", "staff", "admin", "reviewer"]);
  const parsed = EntryEdit.safeParse(edit);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { ok: false, error: "Check the highlighted fields.", fieldErrors };
  }
  try {
    await updateEntry(await getDb(), user, String(id), parsed.data);
  } catch (e) {
    if (e instanceof Forbidden) return { ok: false, error: "You can't change this receipt." };
    return { ok: false, error: (e as Error).message || "Couldn't save. Try again." };
  }
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** The business says a flagged entry looks right. */
export async function looksRight(id: string): Promise<SaveResult> {
  const { markLooksRight } = await import("@/lib/documents");
  const user = await requireUser(["owner", "staff", "admin", "reviewer"]);
  try {
    await markLooksRight(await getDb(), user, String(id));
  } catch (e) {
    if (e instanceof Forbidden) return { ok: false, error: "You can't change this receipt." };
    throw e;
  }
  revalidatePath("/app", "layout");
  return { ok: true };
}
