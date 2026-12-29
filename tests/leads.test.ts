import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testDb, type Database } from "@/db";
import { auditLog, type User } from "@/db/schema";
import { createLoginToken } from "@/lib/auth/core";
import { addPerson, createClient, Forbidden } from "@/lib/clients";
import { booksTypeFor, LeadInput, listLeads, setLeadStatus, submitLead } from "@/lib/leads";

let db: Database;
let admin: User;
const form = { businessName: "Bay Street Kitchen", contactName: "Dana Clarke", email: "Dana@BayStreet.test", whatsappNumber: "+1 (246) 555-0123", booksUsed: "qbo", receiptsPerMonth: "25_75", acceptTerms: "on" };

beforeEach(async () => {
  db = (await testDb()) as unknown as Database;
  admin = (await createLoginToken(db, "boss@clerra.test", "boss@clerra.test"))!.user;
  vi.stubEnv("ADMIN_EMAIL", "boss@clerra.test");
  vi.stubEnv("RESEND_API_KEY", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("website sign-up (WEB-03, ADM-03)", () => {
  it("validates and cleans the form", () => {
    const v = LeadInput.parse(form);
    expect(v.email).toBe("dana@baystreet.test");
    expect(v.whatsappNumber).toBe("+12465550123");
    expect(LeadInput.safeParse({ ...form, email: "nope" }).success).toBe(false);
    expect(LeadInput.safeParse({ ...form, booksUsed: "sage" }).success).toBe(false);
    expect(LeadInput.safeParse({ ...form, whatsappNumber: "" }).success).toBe(true);
    // The Terms and Privacy box must be ticked (WEB-05).
    expect(LeadInput.safeParse({ ...form, acceptTerms: "" }).success).toBe(false);
  });

  it("creates one lead and sends one alert to the admin", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await submitLead(db, LeadInput.parse(form));
    const alerts = log.mock.calls.filter((c) => String(c[0]).includes("New Clerra sign-up: Bay Street Kitchen"));
    log.mockRestore();
    expect(alerts).toHaveLength(1);
    expect(String(alerts[0][0])).toContain("boss@clerra.test");
    const rows = await listLeads(db, admin);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("new");
    expect(rows[0].termsVersion).toBeTruthy();
    expect(rows[0].termsAcceptedAt).toBeInstanceOf(Date);
    expect((await db.select().from(auditLog)).some((a) => a.objectType === "lead")).toBe(true);
  });

  it("only admins see or change leads", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const lead = await submitLead(db, LeadInput.parse(form));
    const c = await createClient(db, admin, { name: "Other", vatRegistered: true, currency: "BBD", booksType: "qbo", approvalMode: "client_approves" });
    const owner = await addPerson(db, admin, c.id, { name: "O", email: "o@x.test", role: "owner" });
    await expect(listLeads(db, owner)).rejects.toBeInstanceOf(Forbidden);
    await expect(setLeadStatus(db, owner, lead.id, "closed")).rejects.toBeInstanceOf(Forbidden);
    await setLeadStatus(db, admin, lead.id, "enrolled", c.id);
    const [row] = await listLeads(db, admin);
    expect(row.status).toBe("enrolled");
    expect(row.clientId).toBe(c.id);
  });

  it("maps the books they use to an export type", () => {
    expect(booksTypeFor("zoho")).toBe("zoho");
    expect(booksTypeFor("spreadsheet")).toBe("xlsx");
    expect(booksTypeFor("none")).toBe("csv");
  });
});
