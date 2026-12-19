"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { Forbidden } from "@/lib/clients";
import { deleteDocuments } from "@/lib/documents";

/** Delete receipts from the business's table (POR-07). The originals are kept by Clerra. */
export async function deleteReceipts(ids: string[]): Promise<{ deleted: number; error?: string }> {
  const user = await requireUser(["owner", "staff"]);
  try {
    const deleted = await deleteDocuments(await getDb(), user, Array.isArray(ids) ? ids.map(String) : []);
    revalidatePath("/app");
    revalidatePath("/app/receipts");
    return { deleted };
  } catch (e) {
    if (e instanceof Forbidden) return { deleted: 0, error: "You can only delete receipts you sent. Ask the owner to delete the others." };
    throw e;
  }
}
