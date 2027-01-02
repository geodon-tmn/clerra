import { and, asc, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import { accounts, clients, documents, settings, suppliers, taxCodes, users, type User } from "@/db/schema";
import { audit } from "./audit";
import { canSeeClient, isStaffRole, normalizeEmail } from "./auth/core";
import type { ImportKind, ImportRow } from "./imports";
import { starterChart, starterTaxCodes, type StarterKind } from "./starter-chart";
import { CustomField, MAX_CUSTOM_FIELDS, MAX_FIELD_VALUES, parseValues, slugKey } from "./custom-fields";

export class Forbidden extends Error {
  constructor() {
    super("Not allowed");
  }
}

const mustBeAdmin = (u: User) => {
  if (u.role !== "admin") throw new Forbidden();
};

export const ClientInput = z.object({
  name: z.string().trim().min(2, "Enter the business name"),
  vatRegistered: z.boolean(),
  currency: z.enum(["BBD", "USD"]),
  booksType: z.enum(["qbo", "qbd", "zoho", "csv", "xlsx"]),
  approvalMode: z.enum(["automatic", "client_approves"]),
  plan: z.enum(["starter", "growth", "pro", "business"]).nullable().default(null),
  managedReview: z.boolean().default(false),
});
export type ClientInput = z.input<typeof ClientInput>;

/** Documents included each month on each plan. */
export const PLANS = {
  starter: { name: "Starter", documents: 25 },
  growth: { name: "Growth", documents: 75 },
  pro: { name: "Pro", documents: 150 },
  business: { name: "Business", documents: 300 },
} as const;

export const UserInput = z.object({
  name: z.string().trim().min(1, "Enter a name"),
  email: z.string().trim().email("Enter a valid email"),
  whatsappNumber: z
    .string()
    .trim()
    .transform((v) => v.replace(/[^\d+]/g, ""))
    .refine((v) => v === "" || /^\+?\d{7,15}$/.test(v), "Enter a WhatsApp number with country code, e.g. +1 246 555 0123")
    .optional(),
  role: z.enum(["owner", "staff"]),
});

/** Businesses this user can see (ADM-06). Owners and staff see only their own (NFR-03). */
export async function listClients(db: Database, user: User) {
  const counts = (table: typeof users | typeof suppliers | typeof accounts | typeof taxCodes) =>
    db.select({ clientId: table.clientId, n: count() }).from(table).groupBy(table.clientId);
  const rows = await db
    .select()
    .from(clients)
    .where(isStaffRole(user.role) ? undefined : eq(clients.id, user.clientId ?? "00000000-0000-0000-0000-000000000000"))
    .orderBy(asc(clients.name));
  const [u, s, a, t] = await Promise.all([counts(users), counts(suppliers), counts(accounts), counts(taxCodes)]);
  const n = (list: { clientId: string | null; n: number }[], id: string) => list.find((r) => r.clientId === id)?.n ?? 0;
  return rows.map((c) => ({ ...c, people: n(u, c.id), suppliers: n(s, c.id), accounts: n(a, c.id), taxCodes: n(t, c.id) }));
}

export async function getClient(db: Database, user: User, clientId: string) {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  const [c] = await db.select().from(clients).where(eq(clients.id, clientId)).limit(1);
  return c ?? null;
}

export async function createClient(db: Database, user: User, input: ClientInput) {
  mustBeAdmin(user);
  const [c] = await db.insert(clients).values(input).returning();
  await audit(db, { userId: user.id, clientId: c.id, objectType: "client", objectId: c.id, action: "create", newValue: input });
  return c;
}

export async function updateClient(db: Database, user: User, clientId: string, input: ClientInput) {
  mustBeAdmin(user);
  const before = await getClient(db, user, clientId);
  const [c] = await db.update(clients).set(input).where(eq(clients.id, clientId)).returning();
  await audit(db, { userId: user.id, clientId, objectType: "client", objectId: clientId, action: "update", oldValue: before, newValue: input });
  return c;
}

export async function setClientStatus(db: Database, user: User, clientId: string, status: "setting_up" | "active" | "paused") {
  mustBeAdmin(user);
  if (status === "active") {
    const missing = (await readiness(db, user, clientId)).missing;
    if (missing.length) throw new Error(`Before activating, add: ${missing.join(", ")}.`);
  }
  await db.update(clients).set({ status }).where(eq(clients.id, clientId));
  await audit(db, { userId: user.id, clientId, objectType: "client", objectId: clientId, action: `status:${status}` });
}

/** What setup still needs before the business can receive documents (ADM-01). */
export async function readiness(db: Database, user: User, clientId: string) {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  const [owners] = await db.select({ n: count() }).from(users).where(and(eq(users.clientId, clientId), eq(users.role, "owner")));
  const [accts] = await db.select({ n: count() }).from(accounts).where(eq(accounts.clientId, clientId));
  const [codes] = await db.select({ n: count() }).from(taxCodes).where(eq(taxCodes.clientId, clientId));
  const missing: string[] = [];
  if (!owners.n) missing.push("an owner");
  if (!accts.n) missing.push("the chart of accounts");
  if (!codes.n) missing.push("tax codes");
  return { owners: owners.n, accounts: accts.n, taxCodes: codes.n, missing };
}

export async function listPeople(db: Database, user: User, clientId: string) {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  return db.select().from(users).where(eq(users.clientId, clientId)).orderBy(asc(users.name));
}

export async function addPerson(db: Database, user: User, clientId: string, input: z.input<typeof UserInput>) {
  mustBeAdmin(user);
  const v = UserInput.parse(input);
  const existing = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${normalizeEmail(v.email)}`).limit(1);
  if (existing.length) throw new Error("Someone with that email already has a Clerra account.");
  const [p] = await db
    .insert(users)
    .values({ clientId, name: v.name, email: normalizeEmail(v.email), whatsappNumber: v.whatsappNumber || null, role: v.role })
    .returning();
  await audit(db, { userId: user.id, clientId, objectType: "user", objectId: p.id, action: "create", newValue: { name: p.name, email: p.email, role: p.role } });
  return p;
}

/**
 * A new setup code for one of the business's people: for their first sign-in, or to reset a
 * forgotten password (it clears the old one and signs them out). Admins only; shown once.
 */
export async function newSetupCodeFor(db: Database, user: User, clientId: string, personId: string) {
  mustBeAdmin(user);
  const [p] = await db.select().from(users).where(and(eq(users.id, personId), eq(users.clientId, clientId)));
  if (!p) throw new Error("Person not found.");
  const { issueSetupCode } = await import("@/lib/auth/core");
  const code = await issueSetupCode(db, p.id);
  await audit(db, { userId: user.id, clientId, objectType: "user", objectId: p.id, action: p.passwordHash ? "reset_password" : "setup_code" });
  return code;
}

/**
 * Email a person the setup code an admin has just made for them. The code must be the one on
 * record (so this can't send arbitrary text), and it goes only to the person's own address.
 */
export async function emailSetupCodeTo(db: Database, user: User, clientId: string, personId: string, code: string, signInUrl: string) {
  mustBeAdmin(user);
  const [p] = await db.select().from(users).where(and(eq(users.id, personId), eq(users.clientId, clientId)));
  const { hashCode } = await import("@/lib/auth/password");
  if (!p?.setupCodeHash || hashCode(code) !== p.setupCodeHash || !p.setupCodeExpiresAt || p.setupCodeExpiresAt < new Date()) throw new Error("That code is no longer valid. Make a new one.");
  const { sendEmail } = await import("@/lib/email");
  const how = await sendEmail(
    p.email,
    "Your Clerra setup code",
    `Hi ${p.name.split(" ")[0]},\n\nYour Clerra account is ready. To sign in for the first time:\n\n1. Go to ${signInUrl}\n2. Enter your email (${p.email}) and this setup code as the password: ${code}\n3. Choose your own password.\n\nThe code works for 14 days. If you didn't expect this, you can ignore this email.\n\nClerra`,
  );
  await audit(db, { userId: user.id, clientId, objectType: "user", objectId: p.id, action: how === "email" ? "email_setup_code" : "email_setup_code_failed" });
  if (how !== "email") throw new Error("The email couldn't be sent. Check RESEND_API_KEY and EMAIL_FROM, or send the code by WhatsApp.");
}

export async function removePerson(db: Database, user: User, clientId: string, personId: string) {
  mustBeAdmin(user);
  const [p] = await db.delete(users).where(and(eq(users.id, personId), eq(users.clientId, clientId))).returning();
  if (p) await audit(db, { userId: user.id, clientId, objectType: "user", objectId: p.id, action: "delete", oldValue: { name: p.name, email: p.email } });
}

/** Add imported rows; names already on the list are left as they are. */
export async function importList(db: Database, user: User, clientId: string, kind: ImportKind, rows: ImportRow[]) {
  mustBeAdmin(user);
  if (!(await getClient(db, user, clientId))) throw new Error("Business not found.");
  if (rows.length === 0) return { added: 0, kept: 0 };
  let inserted: { id: string }[] = [];
  if (kind === "suppliers") {
    inserted = await db.insert(suppliers).values(rows.map((r) => ({ clientId, name: r.name }))).onConflictDoNothing().returning({ id: suppliers.id });
  } else if (kind === "accounts") {
    inserted = await db.insert(accounts).values(rows.map((r) => ({ clientId, fullName: r.name, type: r.type ?? null }))).onConflictDoNothing().returning({ id: accounts.id });
  } else {
    inserted = await db
      .insert(taxCodes)
      .values(rows.map((r) => ({ clientId, name: r.name, rate: r.rate === null || r.rate === undefined ? null : String(r.rate) })))
      .onConflictDoNothing()
      .returning({ id: taxCodes.id });
  }
  await audit(db, { userId: user.id, clientId, objectType: kind, action: "import", newValue: { rows: rows.length, added: inserted.length } });
  return { added: inserted.length, kept: rows.length - inserted.length };
}

export async function listImported(db: Database, user: User, clientId: string) {
  if (!canSeeClient(user, clientId)) throw new Forbidden();
  const [s, a, t] = await Promise.all([
    db.select().from(suppliers).where(eq(suppliers.clientId, clientId)).orderBy(asc(suppliers.name)),
    db.select().from(accounts).where(eq(accounts.clientId, clientId)).orderBy(asc(accounts.fullName)),
    db.select().from(taxCodes).where(eq(taxCodes.clientId, clientId)).orderBy(asc(taxCodes.name)),
  ]);
  return { suppliers: s, accounts: a, taxCodes: t };
}

export async function clearList(db: Database, user: User, clientId: string, kind: ImportKind) {
  mustBeAdmin(user);
  const table = kind === "suppliers" ? suppliers : kind === "accounts" ? accounts : taxCodes;
  const removed = await db.delete(table).where(eq(table.clientId, clientId)).returning({ id: table.id });
  await audit(db, { userId: user.id, clientId, objectType: kind, action: "clear", oldValue: { rows: removed.length } });
}

/* Settings (ADM-05) */

export const SettingsInput = z.object({
  vatRatePercent: z.coerce.number().min(0).max(50),
  confidenceThreshold: z.coerce.number().min(0.5).max(0.99),
  duplicateWindowDays: z.coerce.number().int().min(0).max(30),
  billNumberRule: z.enum(["date_supplier", "date_only", "leave_blank"]),
});

export async function getSettings(db: Database) {
  const [s] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
  if (s) return s;
  const [created] = await db.insert(settings).values({ id: 1 }).onConflictDoNothing().returning();
  return created ?? (await db.select().from(settings).where(eq(settings.id, 1)).limit(1))[0];
}

export async function updateSettings(db: Database, user: User, input: z.input<typeof SettingsInput>) {
  mustBeAdmin(user);
  const v = SettingsInput.parse(input);
  const before = await getSettings(db);
  const next = {
    vatRate: (v.vatRatePercent / 100).toFixed(4),
    confidenceThreshold: v.confidenceThreshold.toFixed(2),
    duplicateWindowDays: v.duplicateWindowDays,
    billNumberRule: v.billNumberRule,
  };
  await db.update(settings).set(next).where(eq(settings.id, 1));
  await audit(db, { userId: user.id, objectType: "settings", objectId: "1", action: "update", oldValue: before, newValue: next });
}

/**
 * Add Clerra's starter chart of accounts for a business with no usable chart (SUP-04).
 * Accounts already on the list are kept; new ones are marked as starter accounts.
 */
export async function addStarterAccounts(db: Database, user: User, clientId: string, kind: StarterKind) {
  mustBeAdmin(user);
  if (!(await getClient(db, user, clientId))) throw new Error("Business not found.");
  const rows = starterChart(kind);
  const inserted = await db
    .insert(accounts)
    .values(rows.map((r) => ({ clientId, fullName: r.name, type: r.type, source: "starter" as const })))
    .onConflictDoNothing()
    .returning({ id: accounts.id });
  await audit(db, { userId: user.id, clientId, objectType: "accounts", action: "starter", newValue: { kind, added: inserted.length } });
  return { added: inserted.length, kept: rows.length - inserted.length };
}

/** Add the standard VAT codes (No VAT and the standard rate from settings) (SUP-05). */
export async function addStarterTaxCodes(db: Database, user: User, clientId: string) {
  mustBeAdmin(user);
  if (!(await getClient(db, user, clientId))) throw new Error("Business not found.");
  const { vatRate } = await getSettings(db);
  const rows = starterTaxCodes(Number(vatRate));
  const inserted = await db
    .insert(taxCodes)
    .values(rows.map((r) => ({ clientId, name: r.name, rate: String(r.rate), source: "starter" as const })))
    .onConflictDoNothing()
    .returning({ id: taxCodes.id });
  await audit(db, { userId: user.id, clientId, objectType: "taxCodes", action: "starter", newValue: { added: inserted.length } });
  return { added: inserted.length, kept: rows.length - inserted.length };
}

/**
 * Delete a business and everything enrolled with it: its people (and their sign-ins), suppliers,
 * accounts and tax codes (ADM-01). Admin only. An active business must be paused first, and the
 * admin must type its name to confirm. The audit log keeps a record of the deletion.
 * A business with documents can't be deleted: originals and extractions are kept (AUD-02).
 */
export async function deleteClient(db: Database, user: User, clientId: string, confirmName: string) {
  mustBeAdmin(user);
  const c = await getClient(db, user, clientId);
  if (!c) throw new Error("Business not found.");
  if (c.status === "active") throw new Error("Pause the business before deleting it.");
  if (confirmName.trim() !== c.name.trim()) throw new Error("Type the business name exactly to confirm.");
  const [docs] = await db.select({ n: count() }).from(documents).where(eq(documents.clientId, clientId));
  if (docs.n > 0) throw new Error(`This business has ${docs.n} ${docs.n === 1 ? "document" : "documents"}. Close the account or erase it instead.`);
  const people = await db.select({ name: users.name, email: users.email, role: users.role }).from(users).where(eq(users.clientId, clientId));
  await db.delete(clients).where(eq(clients.id, clientId));
  await audit(db, { userId: user.id, clientId, objectType: "client", objectId: clientId, action: "delete", oldValue: { ...c, people } });
}

/**
 * Name a business's custom fields, with their allowed values (ADM-08). Admins only. Entries are
 * checked again in the background, so values written on receipts already sent are picked up.
 */
export async function saveCustomFields(db: Database, user: User, clientId: string, input: { key?: string; label: string; values: string; required: boolean }[]) {
  mustBeAdmin(user);
  const before = await getClient(db, user, clientId);
  if (!before) throw new Error("Business not found.");
  const rows = input.filter((f) => f.label.trim());
  if (rows.length > MAX_CUSTOM_FIELDS) throw new Error(`Up to ${MAX_CUSTOM_FIELDS} custom fields.`);
  const labels = new Set<string>();
  const taken = new Set<string>();
  const fields: CustomField[] = rows.map((f) => {
    const label = f.label.trim();
    if (labels.has(label.toLowerCase())) throw new Error(`"${label}" is listed twice.`);
    labels.add(label.toLowerCase());
    const old = before.customFields.find((o) => o.key === f.key);
    const key = old ? old.key : slugKey(label, new Set([...taken, ...before.customFields.map((o) => o.key)]));
    taken.add(key);
    const values = parseValues(f.values);
    if (values.length > MAX_FIELD_VALUES) throw new Error(`Up to ${MAX_FIELD_VALUES} values for ${label}.`);
    return CustomField.parse({ key, label, values, required: f.required });
  });
  await db.update(clients).set({ customFields: fields }).where(eq(clients.id, clientId));
  await db.update(documents).set({ checksVersion: 0 }).where(and(eq(documents.clientId, clientId), eq(documents.status, "checking")));
  await audit(db, { userId: user.id, clientId, objectType: "client", objectId: clientId, action: "custom_fields", oldValue: before.customFields, newValue: fields });
  return fields;
}
