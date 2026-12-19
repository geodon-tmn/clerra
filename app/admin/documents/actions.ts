"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { retryDocument } from "@/lib/documents";
import { enqueue } from "@/lib/jobs";

export async function retry(id: string) {
  const user = await requireUser(["admin", "reviewer"]);
  await retryDocument(await getDb(), user, id);
  enqueue(id);
  redirect(`/admin/documents/${id}?ok=${encodeURIComponent("Queued to be read again.")}`);
}
