"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { Forbidden } from "@/lib/clients";
import type { FieldChange } from "@/lib/documents";

type Result = { ok: true } | { error: string };

async function run(fn: () => Promise<unknown>): Promise<Result> {
  const { UploadError } = await import("@/lib/documents");
  try {
    await fn();
    revalidatePath("/app", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof UploadError) return { error: e.message };
    if (e instanceof Forbidden) return { error: "You can't change this one." };
    return { error: (e as Error).message.includes("Too small") || (e as Error).message.includes("Invalid") ? "That value can't be saved." : "Couldn't save. Try again." };
  }
}

/** Change one value in the statement, or confirm it as it is (POR-05). */
export async function changeField(id: string, change: FieldChange): Promise<Result> {
  const user = await requireUser(["owner", "staff", "admin", "reviewer"]);
  const { changeEntryField } = await import("@/lib/documents");
  return run(async () => changeEntryField(await getDb(), user, id, change));
}

/** Everything on this bill looks right. */
export async function confirmBill(id: string): Promise<Result> {
  const user = await requireUser(["owner", "staff", "admin", "reviewer"]);
  const { markLooksRight } = await import("@/lib/documents");
  return run(async () => markLooksRight(await getDb(), user, id));
}
