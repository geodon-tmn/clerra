"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { SettingsInput, updateSettings } from "@/lib/clients";

export async function saveSettings(formData: FormData) {
  const user = await requireUser(["admin"]);
  const parsed = SettingsInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/admin/settings?error=${encodeURIComponent("Check the values: " + parsed.error.issues[0].path.join(" ") + " " + parsed.error.issues[0].message)}`);
  await updateSettings(await getDb(), user, parsed.data);
  redirect("/admin/settings?ok=Saved.");
}
