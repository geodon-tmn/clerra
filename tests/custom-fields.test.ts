import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { testDb, type Database } from "@/db";
import { clients, documents, type User } from "@/db/schema";
import { createLoginToken } from "@/lib/auth/core";
import { addPerson, addStarterAccounts, addStarterTaxCodes, createClient, Forbidden, saveCustomFields, setClientStatus } from "@/lib/clients";
import { matchValue, norm, parseValues, resolveCustom, type CustomField } from "@/lib/custom-fields";
import { acceptUpload, changeEntryField, listEntries, processDocument, recheckStale, entryStatus } from "@/lib/documents";
import { buildExport, planExport, toExportBill, totalsByField } from "@/lib/exports";
import type { Provider } from "@/lib/extract/providers/types";
import { memoryStore, setFileStore } from "@/lib/files";
import { islandProduce } from "./fixtures";

const UNITS = ["A203", "A302", "A303", "A401", "A502", "AS401"];
const unit: CustomField = { key: "unit", label: "Unit", values: UNITS, required: true };

describe("matching written notes to a field (ADM-08)", () => {
  it("normalises how people write unit numbers", () => {
    expect(norm("Unit A-203")).toBe("A203");
    expect(norm("apt # as401")).toBe("AS401");
    expect(parseValues("A203, A302\nA303;A203\n\n")).toEqual(["A203", "A302", "A303"]);
  });
  it("finds the listed value in a note, without mixing up similar ones", () => {
    expect(matchValue("A401", UNITS).value).toBe("A401");
    expect(matchValue("as 401", UNITS).value).toBe("AS401");
    expect(matchValue("for A203 balcony", UNITS).value).toBe("A203");
    expect(matchValue("A209", UNITS).value).toBeNull();
  });
  it("flags a required field that's missing, unknown, doubled or unsure", () => {
    const r = (texts: [string, number][]) => resolveCustom([unit], { annotations: texts.map(([text, confidence]) => ({ text, confidence })) });
    expect(r([["A302", 0.9]])).toEqual({ values: { unit: "A302" }, flags: [] });
    expect(r([]).flags[0].code).toBe("CUSTOM_MISSING");
    expect(r([["A209", 0.9]]).flags[0]).toMatchObject({ code: "CUSTOM_UNKNOWN", message: expect.stringContaining("A209") });
    expect(r([["A203", 0.9], ["A302", 0.9]]).flags[0].code).toBe("CUSTOM_UNKNOWN");
    expect(r([["A302", 0.4]])).toMatchObject({ values: { unit: "A302" }, flags: [{ code: "CUSTOM_UNSURE" }] });
    // Not required: nothing written is fine.
    expect(resolveCustom([{ ...unit, required: false }], { annotations: [] }).flags).toEqual([]);
    // A value someone set wins over what was read.
    expect(resolveCustom([unit], { annotations: [{ text: "A203", confidence: 0.9 }], custom: { unit: { value: "A401", confidence: 1 } } }).values).toEqual({ unit: "A401" });
  });
  it("takes any text for a field without a list", () => {
    const job: CustomField = { key: "job", label: "Job", values: [], required: true };
    expect(resolveCustom([job], { annotations: [{ text: "Smith kitchen", confidence: 0.9 }] }).values).toEqual({ job: "Smith kitchen" });
    expect(resolveCustom([job], { annotations: [] }).flags[0].code).toBe("CUSTOM_MISSING");
  });
});

describe("custom fields end to end (ADM-08)", () => {
  let db: Database;
  let admin: User;
  let owner: User;
  let clientId: string;
  const png = readFileSync("test-data/samples/island-produce.png");
  const today = new Date("2026-11-28T12:00:00Z");
  const fake = (reply: unknown): Provider => ({ id: "fake", model: "fake-1", async call() { return { text: JSON.stringify(reply), inputTokens: 1, outputTokens: 1 }; } }) as never;
  let n = 0;
  const send = async (annotations: { text: string; confidence: number }[], date = "2026-11-25") => {
    const d = await acceptUpload(db, owner, { name: `r${n}.png`, bytes: Buffer.concat([png, Buffer.from([n])]) });
    await processDocument(db, d.id, fake({ ...islandProduce(), bill_no: { value: String(100 + n++), confidence: 0.97 }, date: { value: date, confidence: 0.97 }, annotations }), today);
    return d.id;
  };

  beforeEach(async () => {
    setFileStore(memoryStore());
    db = (await testDb()) as unknown as Database;
    admin = (await createLoginToken(db, "boss@clerra.test", "boss@clerra.test"))!.user;
    const c = await createClient(db, admin, { name: "Cohost Test", vatRegistered: true, currency: "BBD", booksType: "csv", approvalMode: "client_approves" });
    clientId = c.id;
    owner = await addPerson(db, admin, c.id, { name: "Owner", email: "ceo@cohost.test", role: "owner" });
    await addStarterAccounts(db, admin, c.id, "food");
    await addStarterTaxCodes(db, admin, c.id);
    await setClientStatus(db, admin, c.id, "active");
  });

  it("admins name the fields; keys stay when the name changes", async () => {
    await expect(saveCustomFields(db, owner, clientId, [{ label: "Unit", values: "A203", required: true }])).rejects.toBeInstanceOf(Forbidden);
    const [f] = await saveCustomFields(db, admin, clientId, [{ label: "Unit", values: UNITS.join(", "), required: true }, { label: "", values: "", required: true }]);
    expect(f).toEqual({ key: "unit", label: "Unit", values: UNITS, required: true });
    const [g] = await saveCustomFields(db, admin, clientId, [{ key: "unit", label: "Apartment", values: "A203", required: false }]);
    expect(g.key).toBe("unit");
    await expect(saveCustomFields(db, admin, clientId, [{ label: "Unit", values: "", required: true }, { label: "unit", values: "", required: true }])).rejects.toThrow(/twice/);
  });

  it("reads the unit written on the receipt, flags a missing one, and exports it", async () => {
    await saveCustomFields(db, admin, clientId, [{ label: "Unit", values: UNITS.join("\n"), required: true }]);
    const good = await send([{ text: "Unit A-302", confidence: 0.92 }]);
    const missing = await send([], "2026-11-02");
    const entries = await listEntries(db, owner, clientId);
    const e = (id: string) => entries.find((x) => x.id === id)!;
    expect(e(good).custom).toEqual({ unit: "A302" });
    expect(entryStatus(e(good)).label).toBe("Ready");
    expect(entryStatus(e(missing)).label).toBe("Needs attention");
    expect(entryStatus(e(missing)).reasons.join(" ")).toMatch(/unit/i);

    // The team adds it from the statement: only listed values, in the list's spelling.
    await expect(changeEntryField(db, owner, missing, { field: "custom", key: "unit", value: "A999" })).rejects.toThrow(/from the list/);
    await changeEntryField(db, owner, missing, { field: "custom", key: "unit", value: "as401" });
    const fixed = (await listEntries(db, owner, clientId)).find((x) => x.id === missing)!;
    expect(fixed.custom).toEqual({ unit: "AS401" });
    expect(entryStatus(fixed).label).toBe("Ready");

    const plan = await planExport(db, owner, clientId, { period: { year: 2026, month: 11 }, onlyNew: false });
    const [head, ...rows] = buildExport("ledger", plan.bills, plan.tax).csv.trim().split("\r\n").map((l) => l.split(","));
    expect(head.slice(0, 3)).toEqual(["Bill no.", "Supplier", "Unit"]);
    expect(new Set(rows.map((r) => r[2]))).toEqual(new Set(["A302", "AS401"]));
    expect(buildExport("qbo", plan.bills, plan.tax).csv).toMatch(/Unit: A302/);
  });

  it("splits one receipt across units, with each item's amount and VAT (ADM-09)", async () => {
    await saveCustomFields(db, admin, clientId, [{ label: "Unit", values: UNITS.join(","), required: true }]);
    // Two units written: the reader can't choose, so it asks.
    const id = await send([{ text: "A203", confidence: 0.9 }, { text: "A302", confidence: 0.9 }]);
    let e = (await listEntries(db, owner, clientId)).find((x) => x.id === id)!;
    expect(entryStatus(e).reasons.join(" ")).toMatch(/Set the unit on each item/);
    // Tomatoes (30 + 5.25 VAT) to A203, onions (10 + 1.75 VAT) to A302.
    await changeEntryField(db, owner, id, { field: "lineCustom", line: 0, key: "unit", value: "A203" });
    e = (await listEntries(db, owner, clientId)).find((x) => x.id === id)!;
    expect(e.lines.map((l) => l.custom.unit)).toEqual(["A203", null]);
    expect(entryStatus(e).reasons.join(" ")).toMatch(/Some items have no unit/);
    await changeEntryField(db, owner, id, { field: "lineCustom", line: 1, key: "unit", value: "a302" });
    e = (await listEntries(db, owner, clientId)).find((x) => x.id === id)!;
    expect(e.custom).toEqual({ unit: "A203 + A302" });
    expect(entryStatus(e).label).toBe("Ready");

    const tax = { standard: "VAT 17.5%", zero: "Zero", other: "Other" };
    const by = totalsByField([toExportBill(e, [unit])], tax, 0);
    expect(by.get("A203")).toMatchObject({ subtotal: 30, vat: 5.25, total: 35.25 });
    expect(by.get("A302")).toMatchObject({ subtotal: 10, vat: 1.75, total: 11.75 });

    const plan = await planExport(db, owner, clientId, { period: { year: 2026, month: 11 }, onlyNew: false });
    const rows = buildExport("ledger", plan.bills, plan.tax).csv.trim().split("\r\n").slice(1).map((l) => l.split(","));
    expect(rows.map((r) => r[2])).toEqual(["A203", "A302"]);
    const qbo = buildExport("qbo", plan.bills, plan.tax).csv;
    expect(qbo).toMatch(/Unit A203: /);
    expect(qbo).toMatch(/Unit A302: /);

    // One unit for the whole receipt again: the items stop carrying their own.
    await changeEntryField(db, owner, id, { field: "custom", key: "unit", value: "A401" });
    e = (await listEntries(db, owner, clientId)).find((x) => x.id === id)!;
    expect(e.custom).toEqual({ unit: "A401" });
    expect(e.lines.every((l) => !("unit" in l.custom))).toBe(true);
  });

  it("picks up units on receipts sent before the field was set up", async () => {
    const id = await send([{ text: "A203", confidence: 0.95 }]);
    expect((await db.select().from(documents).where(eq(documents.id, id)))[0].custom).toEqual({});
    await saveCustomFields(db, admin, clientId, [{ label: "Unit", values: UNITS.join(","), required: true }]);
    await recheckStale(db);
    expect((await db.select().from(documents).where(eq(documents.id, id)))[0].custom).toEqual({ unit: "A203" });
    expect((await db.select().from(clients).where(eq(clients.id, clientId)))[0].customFields).toHaveLength(1);
  });
});
