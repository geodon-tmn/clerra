"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { Forbidden } from "@/lib/clients";
import { removeLesson } from "@/lib/learning";

/** Stop using one thing Clerra learned (EXT-09). Owners, or Clerra for outsourced review. */
export async function forgetLesson(id: string): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser(["owner", "staff", "admin", "reviewer"]);
  try {
    await removeLesson(await getDb(), user, String(id));
  } catch (e) {
    if (e instanceof Forbidden) return { ok: false, error: "Only the business's owner can remove what Clerra learned." };
    throw e;
  }
  revalidatePath("/app/settings/learned");
  return { ok: true };
}
