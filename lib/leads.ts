import { LEGAL } from "./legal";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import { leads, type Lead, type User } from "@/db/schema";
import { audit } from "./audit";
import { Forbidden } from "./clients";
import { sendEmail } from "./email";

export const BOOKS_OPTIONS = [
  ["qbo", "QuickBooks Online"],
  ["qbd", "QuickBooks Desktop"],
  ["zoho", "Zoho Books"],
  ["spreadsheet", "Excel or Google Sheets"],
  ["other", "Other accounting software"],
  ["none", "No software yet"],
] as const;

export const VOLUME_OPTIONS = [
  ["under_25", "Under 25"],
  ["25_75", "25 to 75"],
  ["75_150", "75 to 150"],
  ["over_150", "More than 150"],
  ["unsure", "Not sure"],
] as const;

const keys = <T extends readonly (readonly [string, string])[]>(o: T) => o.map(([k]) => k) as [T[number][0], ...T[number][0][]];
export const labelFor = (opts: readonly (readonly [string, string])[], key: string) => opts.find(([k]) => k === key)?.[1] ?? key;

/** The website sign-up request (WEB-03). */
export const LeadInput = z.object({
  businessName: z.string().trim().min(2, "Enter your business name").max(120),
  contactName: z.string().trim().min(1, "Enter your name").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(200),
  whatsappNumber: z
    .string()
    .trim()
    .transform((v) => v.replace(/[^\d+]/g, ""))
    .refine((v) => v === "" || /^\+?\d{7,15}$/.test(v), "Enter a WhatsApp number with country code, e.g. +1 246 555 0123"),
  booksUsed: z.enum(keys(BOOKS_OPTIONS), { error: "Choose the books you use" }),
  receiptsPerMonth: z.enum(keys(VOLUME_OPTIONS), { error: "Choose roughly how many receipts" }),
  /** They ticked that they read and accept the Terms and Privacy statement (WEB-05). */
  acceptTerms: z.literal("on", { error: "Please read and accept the Terms and Privacy statement" }),
});
export type LeadInput = z.infer<typeof LeadInput>;

/** Save a sign-up request and alert the admin: one lead, one alert (WEB-03). */
export async function submitLead(db: Database, input: LeadInput): Promise<Lead> {
  const [lead] = await db
    .insert(leads)
    .values({ ...(({ acceptTerms: _, ...rest }) => rest)(input), whatsappNumber: input.whatsappNumber || null, termsVersion: LEGAL.VERSION, termsAcceptedAt: new Date() })
    .returning();
  await audit(db, { userId: null, objectType: "lead", objectId: lead.id, action: "created", newValue: input });
  const admin = process.env.ADMIN_EMAIL?.trim();
  if (admin) {
    const base = process.env.APP_URL?.trim().replace(/\/$/, "") ?? "";
    await sendEmail(
      admin,
      `New Clerra sign-up: ${lead.businessName}`,
      [
        `${lead.contactName} from ${lead.businessName} asked to start with Clerra.`,
        ``,
        `Email: ${lead.email}`,
        `WhatsApp: ${lead.whatsappNumber ?? "not given"}`,
        `Books: ${labelFor(BOOKS_OPTIONS, lead.booksUsed)}`,
        `Receipts per month: ${labelFor(VOLUME_OPTIONS, lead.receiptsPerMonth)}`,
        ``,
        `See it in the admin portal: ${base}/admin/leads`,
      ].join("\n"),
    ).catch((e) => console.error("[lead] Alert failed", e));
  }
  return lead;
}

const mustBeStaffAdmin = (u: User) => {
  if (u.role !== "admin") throw new Forbidden();
};

/** Sign-up requests, newest first (ADM-03). Admin only. */
export async function listLeads(db: Database, user: User): Promise<Lead[]> {
  mustBeStaffAdmin(user);
  return db.select().from(leads).orderBy(desc(leads.createdAt));
}

export async function getLead(db: Database, user: User, id: string): Promise<Lead | undefined> {
  mustBeStaffAdmin(user);
  const [lead] = await db.select().from(leads).where(eq(leads.id, id));
  return lead;
}

export const LeadStatus = z.enum(["new", "contacted", "enrolled", "closed"]);

export async function setLeadStatus(db: Database, user: User, id: string, status: z.infer<typeof LeadStatus>, clientId?: string) {
  mustBeStaffAdmin(user);
  const before = await getLead(db, user, id);
  if (!before) return;
  await db.update(leads).set({ status, ...(clientId ? { clientId } : {}) }).where(eq(leads.id, id));
  await audit(db, { userId: user.id, clientId: clientId ?? before.clientId, objectType: "lead", objectId: id, action: "status", oldValue: before.status, newValue: status });
}

/** Map what the lead said they use to the enrolment form's books type. */
export function booksTypeFor(booksUsed: string): "qbo" | "qbd" | "zoho" | "xlsx" | "csv" {
  return booksUsed === "qbo" || booksUsed === "qbd" || booksUsed === "zoho" ? booksUsed : booksUsed === "spreadsheet" ? "xlsx" : "csv";
}
