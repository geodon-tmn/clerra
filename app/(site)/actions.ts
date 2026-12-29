"use server";

import { getDb } from "@/db";
import { LeadInput, submitLead } from "@/lib/leads";

export type SignupState = { ok: boolean; errors: Record<string, string>; values: Record<string, string> };

const FIELDS = ["businessName", "contactName", "email", "whatsappNumber", "booksUsed", "receiptsPerMonth", "acceptTerms"] as const;

/** Website sign-up request (WEB-03). */
export async function requestSignup(_prev: SignupState, formData: FormData): Promise<SignupState> {
  const values = Object.fromEntries(FIELDS.map((k) => [k, String(formData.get(k) ?? "")]));
  // Bots fill every field, including this hidden one; people never see it.
  if (String(formData.get("website") ?? "") !== "") return { ok: true, errors: {}, values: {} };
  const parsed = LeadInput.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { ok: false, errors, values };
  }
  await submitLead(await getDb(), parsed.data);
  return { ok: true, errors: {}, values: {} };
}
