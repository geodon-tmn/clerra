"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { LeadStatus, setLeadStatus } from "@/lib/leads";

export async function changeLeadStatus(id: string, formData: FormData) {
  const user = await requireUser(["admin"]);
  const status = LeadStatus.safeParse(formData.get("status"));
  if (!status.success) return;
  await setLeadStatus(await getDb(), user, id, status.data);
  revalidatePath("/admin/leads");
}
