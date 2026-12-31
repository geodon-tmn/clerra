"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { saveCustomFields, addPerson, emailSetupCodeTo, newSetupCodeFor, addStarterAccounts, addStarterTaxCodes, clearList, deleteClient, ClientInput, createClient, importList, removePerson, setClientStatus, updateClient } from "@/lib/clients";
import { closeClient, eraseClient, EraseError, reopenClient } from "@/lib/erase";
import { parseImport, type ImportKind } from "@/lib/imports";
import { getLead, setLeadStatus } from "@/lib/leads";
import { STARTER_KINDS, type StarterKind } from "@/lib/starter-chart";

const back = (id: string, step: string, msg?: { ok?: string; error?: string }) => {
  const q = new URLSearchParams({ step });
  if (msg?.ok) q.set("ok", msg.ok);
  if (msg?.error) q.set("error", msg.error);
  return `/admin/businesses/${id}?${q}`;
};

function clientFromForm(f: FormData) {
  return ClientInput.safeParse({
    name: f.get("name"),
    vatRegistered: f.get("vatRegistered") === "on",
    currency: f.get("currency"),
    booksType: f.get("booksType"),
    approvalMode: f.get("approvalMode"),
    plan: f.get("plan") || null,
    managedReview: f.get("managedReview") === "on",
  });
}

export async function createBusiness(formData: FormData) {
  const user = await requireUser(["admin"]);
  const input = clientFromForm(formData);
  if (!input.success) redirect(`/admin/businesses/new?error=${encodeURIComponent(input.error.issues[0].message)}`);
  const db = await getDb();
  const c = await createClient(db, user, input.data);
  const leadId = String(formData.get("leadId") ?? "");
  const lead = leadId ? await getLead(db, user, leadId) : undefined;
  if (lead) {
    await setLeadStatus(db, user, lead.id, "enrolled", c.id);
    try {
      await addPerson(db, user, c.id, { name: lead.contactName, email: lead.email, whatsappNumber: lead.whatsappNumber ?? "", role: "owner" });
      redirect(back(c.id, "people", { ok: `Business created and ${lead.contactName} added as owner from the sign-up request.` }));
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("Someone with that email")) {
        redirect(back(c.id, "people", { error: `Business created, but ${lead.email} already has a Clerra account, so add the owner by hand.` }));
      }
      throw e;
    }
  }
  redirect(back(c.id, "people", { ok: "Business created. Now add the people who'll use Clerra." }));
}

export async function saveBusiness(id: string, formData: FormData) {
  const user = await requireUser(["admin"]);
  const input = clientFromForm(formData);
  if (!input.success) redirect(back(id, "details", { error: input.error.issues[0].message }));
  await updateClient(await getDb(), user, id, input.data);
  revalidatePath(`/admin/businesses/${id}`);
  redirect(back(id, "details", { ok: "Saved." }));
}

export async function addBusinessPerson(id: string, formData: FormData) {
  const user = await requireUser(["admin"]);
  try {
    await addPerson(await getDb(), user, id, {
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      whatsappNumber: String(formData.get("whatsappNumber") ?? ""),
      role: formData.get("role") === "staff" ? "staff" : "owner",
    });
  } catch (e) {
    const msg = e instanceof Error && "issues" in e ? (e as unknown as { issues: { message: string }[] }).issues[0].message : (e as Error).message;
    redirect(back(id, "people", { error: msg }));
  }
  redirect(back(id, "people", { ok: "Added. Now make their setup code and send it to them." }));
}

/** Make a setup code for a person and hand it back to show once on screen (never in the address). */
export async function makeSetupCode(id: string, personId: string): Promise<{ code: string } | { error: string }> {
  const user = await requireUser(["admin"]);
  try {
    const code = await newSetupCodeFor(await getDb(), user, id, personId);
    revalidatePath(`/admin/businesses/${id}`);
    return { code };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Email the setup code just made to that person. */
export async function emailSetupCode(id: string, personId: string, code: string): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser(["admin"]);
  try {
    const { baseUrl } = await import("@/lib/url");
    await emailSetupCodeTo(await getDb(), user, id, personId, code, `${await baseUrl()}/signin`);
    return { ok: true };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function removeBusinessPerson(id: string, personId: string) {
  const user = await requireUser(["admin"]);
  await removePerson(await getDb(), user, id, personId);
  redirect(back(id, "people", { ok: "Removed." }));
}

const STEP: Record<ImportKind, string> = { suppliers: "suppliers", accounts: "accounts", taxCodes: "tax" };
const NOUN: Record<ImportKind, string> = { suppliers: "suppliers", accounts: "accounts", taxCodes: "tax codes" };

/** Import a list from an uploaded CSV file or pasted text (SUP-01, SUP-04, SUP-05). */
export async function importBusinessList(id: string, kind: ImportKind, formData: FormData) {
  const user = await requireUser(["admin"]);
  const file = formData.get("file");
  let text = String(formData.get("text") ?? "");
  if (file instanceof File && file.size > 0) {
    if (file.size > 5 * 1024 * 1024) redirect(back(id, STEP[kind], { error: "That file is over 5 MB." }));
    text = await file.text();
  }
  if (!text.trim()) redirect(back(id, STEP[kind], { error: "Choose a CSV file or paste the list." }));
  const parsed = parseImport(text, kind);
  if (parsed.rows.length === 0) redirect(back(id, STEP[kind], { error: `No ${NOUN[kind]} found. Check the file has a name column.` }));
  const { added, kept } = await importList(await getDb(), user, id, kind, parsed.rows);
  const extra = [kept && `${kept} already on the list`, parsed.duplicates && `${parsed.duplicates} duplicate rows skipped`].filter(Boolean).join(", ");
  redirect(back(id, STEP[kind], { ok: `Added ${added} ${NOUN[kind]}${extra ? ` (${extra})` : ""}.` }));
}

export async function clearBusinessList(id: string, kind: ImportKind) {
  const user = await requireUser(["admin"]);
  await clearList(await getDb(), user, id, kind);
  redirect(back(id, STEP[kind], { ok: `Cleared the ${NOUN[kind]}.` }));
}

export async function setBusinessStatus(id: string, status: "active" | "paused" | "setting_up") {
  const user = await requireUser(["admin"]);
  try {
    await setClientStatus(await getDb(), user, id, status);
  } catch (e) {
    redirect(back(id, "finish", { error: (e as Error).message }));
  }
  redirect(back(id, "finish", { ok: status === "active" ? "Active. This business can now send documents." : status === "paused" ? "Paused." : "Moved back to setting up." }));
}

export async function addStarterChart(id: string, formData: FormData) {
  const user = await requireUser(["admin"]);
  const kind = String(formData.get("kind")) as StarterKind;
  if (!STARTER_KINDS.some(([k]) => k === kind)) redirect(back(id, "accounts", { error: "Choose the kind of business." }));
  const { added, kept } = await addStarterAccounts(await getDb(), user, id, kind);
  redirect(back(id, "accounts", { ok: `Added ${added} starter accounts${kept ? ` (${kept} already on the list)` : ""}. Agree them with the owner or bookkeeper.` }));
}

export async function addStarterVat(id: string) {
  const user = await requireUser(["admin"]);
  const { added } = await addStarterTaxCodes(await getDb(), user, id);
  redirect(back(id, "tax", { ok: `Added ${added} VAT codes.` }));
}

export async function deleteBusiness(id: string, formData: FormData) {
  const user = await requireUser(["admin"]);
  try {
    await deleteClient(await getDb(), user, id, String(formData.get("confirmName") ?? ""));
  } catch (e) {
    redirect(back(id, "details", { error: (e as Error).message }));
  }
  revalidatePath("/admin");
  redirect("/admin?deleted=1");
}

/** Close an account: paused now, erased permanently after the retention period (WEB-05). */
export async function closeBusiness(id: string) {
  const user = await requireUser(["admin"]);
  await closeClient(await getDb(), user, id);
  redirect(back(id, "details", { ok: "Account closed. People can still sign in to download their exports until the erase date." }));
}

export async function reopenBusiness(id: string) {
  const user = await requireUser(["admin"]);
  await reopenClient(await getDb(), user, id);
  redirect(back(id, "details", { ok: "Reopened. Nothing will be erased. Set it to active on the Finish step when they're ready." }));
}

/** Erase everything for a business now, at its request (WEB-05). Can't be undone. */
export async function eraseBusiness(id: string, formData: FormData) {
  const user = await requireUser(["admin"]);
  let r: { documents: number; people: number };
  try {
    r = await eraseClient(await getDb(), user, id, String(formData.get("confirmName") ?? ""), String(formData.get("reason") ?? ""));
  } catch (e) {
    if (e instanceof EraseError) redirect(back(id, "details", { error: e.message }));
    throw e;
  }
  revalidatePath("/admin");
  redirect(`/admin?erased=${r.documents}`);
}

/** Name the business's custom fields and their values (ADM-08). */
export async function saveFields(id: string, formData: FormData) {
  const user = await requireUser(["admin"]);
  const rows = [0, 1, 2].map((i) => ({
    key: String(formData.get(`key${i}`) ?? "") || undefined,
    label: String(formData.get(`label${i}`) ?? ""),
    values: String(formData.get(`values${i}`) ?? ""),
    required: formData.get(`required${i}`) === "on",
  }));
  let n = 0;
  try {
    n = (await saveCustomFields(await getDb(), user, id, rows)).length;
  } catch (e) {
    redirect(back(id, "details", { error: (e as Error).message }));
  }
  revalidatePath(`/admin/businesses/${id}`);
  redirect(back(id, "details", { ok: n ? "Custom fields saved. Receipts already sent are being checked for them now." : "Custom fields removed." }));
}
