import { eq } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { testDb, type Database } from "@/db";
import { auditLog, documents, extractions, type User } from "@/db/schema";
import { createLoginToken } from "@/lib/auth/core";
import { addPerson, addStarterAccounts, addStarterTaxCodes, createClient, deleteClient, Forbidden, setClientStatus } from "@/lib/clients";
import { acceptUpload, findDuplicates, getDocument, listDocuments, listExtractions, processDocument, readOriginal, UploadError } from "@/lib/documents";
import { sheetToText } from "@/lib/extract/sheet";
import type { Provider } from "@/lib/extract/providers/types";
import { memoryStore, setFileStore } from "@/lib/files";
import { islandProduce } from "./fixtures";

let db: Database;
let admin: User;
let owner: User;
let otherOwner: User;
let clientId: string;
const png = readFileSync("test-data/samples/island-produce.png");
const today = new Date("2026-11-28T12:00:00Z");

function fake(reply: unknown): Provider & { seen: string[] } {
  const p = {
    id: "fake",
    model: "fake-1",
    seen: [] as string[],
    async call(file: { mimeType: string; text?: string }) {
      p.seen.push(file.mimeType === "text/plain" ? file.text! : file.mimeType);
      return { text: typeof reply === "string" ? reply : JSON.stringify(reply), inputTokens: 100, outputTokens: 50 };
    },
  };
  return p;
}

async function activeBusiness(name: string, email: string) {
  const c = await createClient(db, admin, { name, vatRegistered: true, currency: "BBD", booksType: "qbo", approvalMode: "client_approves" });
  const o = await addPerson(db, admin, c.id, { name: "Owner", email, role: "owner" });
  await addStarterAccounts(db, admin, c.id, "food");
  await addStarterTaxCodes(db, admin, c.id);
  await setClientStatus(db, admin, c.id, "active");
  return { c, o };
}

beforeEach(async () => {
  setFileStore(memoryStore());
  db = (await testDb()) as unknown as Database;
  admin = (await createLoginToken(db, "boss@clerra.test", "boss@clerra.test"))!.user;
  ({ c: { id: clientId }, o: owner } = await activeBusiness("Bay Street Kitchen", "dana@bay.test"));
  ({ o: otherOwner } = await activeBusiness("Coral Hardware", "marcus@coral.test"));
});

describe("upload (CAP-04, CAP-05)", () => {
  it("stores the original byte for byte with its hash and records the uploader", async () => {
    const doc = await acceptUpload(db, owner, { name: "receipt.png", bytes: png });
    expect(doc.status).toBe("received");
    expect(doc.uploadedBy).toBe(owner.id);
    expect(doc.sha256).toMatch(/^[0-9a-f]{64}$/);
    const back = await readOriginal(db, owner, doc.id);
    expect(back!.bytes.equals(png)).toBe(true);
    expect((await db.select().from(auditLog)).some((a) => a.action === "upload" && a.objectId === doc.id)).toBe(true);
  });

  it("creates one document per file", async () => {
    for (let i = 0; i < 5; i++) await acceptUpload(db, owner, { name: `r${i}.png`, bytes: Buffer.concat([png, Buffer.from([i])]) });
    expect(await listDocuments(db, owner, clientId)).toHaveLength(5);
  });

  it("refuses unsupported, empty and oversized files, and inactive accounts", async () => {
    await expect(acceptUpload(db, owner, { name: "notes.docx", bytes: Buffer.from("x") })).rejects.toBeInstanceOf(UploadError);
    await expect(acceptUpload(db, owner, { name: "a.png", bytes: Buffer.alloc(0) })).rejects.toThrow(/empty/);
    await expect(acceptUpload(db, owner, { name: "a.pdf", bytes: Buffer.alloc(20 * 1024 * 1024 + 1) })).rejects.toThrow(/20 MB/);
    await setClientStatus(db, admin, clientId, "paused");
    await expect(acceptUpload(db, owner, { name: "a.png", bytes: png })).rejects.toThrow(/active/);
  });

  it("flags the same file sent twice (VAL-01)", async () => {
    const first = await acceptUpload(db, owner, { name: "a.png", bytes: png });
    const second = await acceptUpload(db, owner, { name: "copy.png", bytes: png });
    expect(first.flags).toEqual([]);
    expect(second.flags.map((f) => f.code)).toEqual(["DUPLICATE_FILE"]);
    expect(second.duplicateOf).toBe(first.id);
  });

  it("keeps businesses apart (NFR-03)", async () => {
    const doc = await acceptUpload(db, owner, { name: "a.png", bytes: png });
    expect(await getDocument(db, otherOwner, doc.id)).toBeUndefined();
    expect(await readOriginal(db, otherOwner, doc.id)).toBeUndefined();
    await expect(listDocuments(db, otherOwner, clientId)).rejects.toBeInstanceOf(Forbidden);
    await expect(acceptUpload(db, admin, { name: "a.png", bytes: png })).rejects.toBeInstanceOf(Forbidden);
    await expect(listExtractions(db, owner, doc.id)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("background reading (NFR-07, EXT-05, VAL-01 to VAL-05)", () => {
  it("saves the extraction and a summary, and moves to checking", async () => {
    const doc = await acceptUpload(db, owner, { name: "a.png", bytes: png });
    await processDocument(db, doc.id, fake(islandProduce()), today);
    const after = (await getDocument(db, owner, doc.id))!;
    expect(after.status).toBe("checking");
    expect(after.supplierName).toBe("Island Produce");
    expect(after.total).toBe("47.00");
    expect(after.attempts).toBe(1);
    const runs = await listExtractions(db, admin, doc.id);
    expect(runs).toHaveLength(1);
    expect(runs[0].model).toBe("fake-1");
    expect(runs[0].promptVersion).toBeTruthy();
    expect(runs[0].raw).toHaveLength(1);
  });

  it("keeps every extraction when a document is read again (AUD-02)", async () => {
    const doc = await acceptUpload(db, owner, { name: "a.png", bytes: png });
    await processDocument(db, doc.id, fake(islandProduce()), today);
    await processDocument(db, doc.id, fake(islandProduce()), today);
    expect(await db.select().from(extractions)).toHaveLength(2);
  });

  it("flags the same bill sent as a different file", async () => {
    const a = await acceptUpload(db, owner, { name: "a.pdf", bytes: Buffer.from("%PDF-1.4 a") });
    const b = await acceptUpload(db, owner, { name: "b.png", bytes: png });
    await processDocument(db, a.id, fake(islandProduce()), today);
    await processDocument(db, b.id, fake(islandProduce()), today);
    const second = (await getDocument(db, owner, b.id))!;
    expect(second.flags.map((f) => f.code)).toContain("DUPLICATE_BILL");
    expect(second.duplicateOf).toBe(a.id);
  });

  it("waits, without using an attempt, while no model is set up", async () => {
    const a = await acceptUpload(db, owner, { name: "a.png", bytes: png });
    await processDocument(db, a.id, null, today);
    const waiting = (await getDocument(db, owner, a.id))!;
    expect(waiting.status).toBe("received");
    expect(waiting.attempts).toBe(0);
    expect(waiting.error).toMatch(/model/);
    await processDocument(db, a.id, fake(islandProduce()), today);
    expect((await getDocument(db, owner, a.id))!.status).toBe("checking");
  });

  it("tries an unusable reply again, and only says Couldn't read after 3 attempts", async () => {
    const b = await acceptUpload(db, owner, { name: "b.png", bytes: png });
    await processDocument(db, b.id, fake("not json"), today);
    expect((await getDocument(db, owner, b.id))!.status).toBe("received");
    await processDocument(db, b.id, fake("not json"), today);
    expect((await getDocument(db, owner, b.id))!.status).toBe("received");
    await processDocument(db, b.id, fake("not json"), today);
    const failed = (await getDocument(db, owner, b.id))!;
    expect(failed.status).toBe("failed");
    expect(failed.attempts).toBe(3);
    expect(await listExtractions(db, admin, b.id)).toHaveLength(3); // every failed run is kept
  });

  it("reads a document that failed earlier once a working model is there", async () => {
    const c = await acceptUpload(db, owner, { name: "c.png", bytes: png });
    await processDocument(db, c.id, fake("not json"), today);
    await processDocument(db, c.id, fake(islandProduce()), today);
    const read = (await getDocument(db, owner, c.id))!;
    expect(read.status).toBe("checking");
    expect(read.error).toBeNull();
  });

  it("re-checks saved readings with newer checks, without calling the model", async () => {
    const { listEntries, CHECKS_VERSION } = await import("@/lib/documents");
    // A VAT-inclusive receipt: subtotal printed as the full price.
    const inclusive = { ...islandProduce(), date: { value: "2026-11-25", confidence: 0.99 }, subtotal: { value: 47, confidence: 0.95 }, lines: [{ description: "Lunch", quantity: 1, unit: null, unit_price: 47, amount: 47, tax_code: "VAT_17_5" as const, tax_amount: null, confidence: 0.95 }] };
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    await processDocument(db, d.id, fake(inclusive), today);
    // Pretend it was checked by an older version that flagged it.
    await db.update(documents).set({ checksVersion: 0, flags: [{ code: "TOTAL_MISMATCH", message: "old" }], subtotal: "47.00" });
    const [e] = await listEntries(db, owner, clientId);
    expect(e.checksVersion).toBe(CHECKS_VERSION);
    expect(e.subtotal).toBe("40.00");
    expect(e.flags.map((f) => f.code)).not.toContain("TOTAL_MISMATCH");
    expect(await db.select().from(extractions)).toHaveLength(1); // no new model run
  });

  it("re-checks old readings in the background, and counts attention without loading the statement (NFR-01)", async () => {
    const { listEntries, recheckStale, attentionCount, entryStatus, CHECKS_VERSION } = await import("@/lib/documents");
    const inclusive = { ...islandProduce(), date: { value: "2026-11-25", confidence: 0.99 }, subtotal: { value: 47, confidence: 0.95 }, lines: [{ description: "Lunch", quantity: 1, unit: null, unit_price: 47, amount: 47, tax_code: "VAT_17_5" as const, tax_amount: null, confidence: 0.95 }] };
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    await processDocument(db, d.id, fake(inclusive), today);
    const bad = await acceptUpload(db, owner, { name: "bad.png", bytes: Buffer.concat([png, Buffer.from("x")]) });
    await processDocument(db, bad.id, fake("not json"), today);
    await db.update(documents).set({ checksVersion: 0, flags: [{ code: "TOTAL_MISMATCH", message: "old" }], subtotal: "47.00" }).where(eq(documents.id, d.id));
    expect(await recheckStale(db)).toBe(1);
    const [fresh] = await db.select().from(documents).where(eq(documents.id, d.id));
    expect(fresh.checksVersion).toBe(CHECKS_VERSION);
    expect(fresh.flags.map((f) => f.code)).not.toContain("TOTAL_MISMATCH");
    expect(await recheckStale(db)).toBe(0);
    const entries = await listEntries(db, admin, clientId);
    const slow = entries.filter((e) => ["Needs attention", "Couldn't read"].includes(entryStatus(e).label)).length;
    expect(await attentionCount(db, admin, clientId)).toBe(slow);
    await expect(attentionCount(db, otherOwner, clientId)).rejects.toBeInstanceOf(Forbidden);
  });

  it("reads a spreadsheet invoice as text (CAP-07)", async () => {
    const csv = Buffer.from("Supplier,Invoice,Date,Item,Qty,Amount,VAT\nIsland Produce,45,25/11/2026,Tomatoes,3,30.00,5.25\n,,,Onions,2,10.00,1.75\n");
    const doc = await acceptUpload(db, owner, { name: "invoice.csv", bytes: csv });
    const p = fake(islandProduce());
    await processDocument(db, doc.id, p, today);
    expect(p.seen[0]).toContain("Island Produce,45,25/11/2026,Tomatoes");
    expect((await getDocument(db, owner, doc.id))!.status).toBe("checking");
  });
});

describe("spreadsheet text (CAP-07)", () => {
  it("turns an Excel workbook into rows, using formula results", async () => {
    const { default: ExcelJS } = await import("exceljs");
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Invoice");
    ws.addRow(["Item", "Qty", "Amount"]);
    ws.addRow(["Plywood, 4x8", 4, 180]);
    ws.addRow([]);
    ws.addRow(["Total", null, { formula: "C2", result: 180 }]);
    const text = await sheetToText("bill.xlsx", Buffer.from(await wb.xlsx.writeBuffer()));
    expect(text.split("\n")).toEqual(["Item,Qty,Amount", '"Plywood, 4x8",4,180', "Total,,180"]);
  });
});

describe("duplicate rules (VAL-01)", () => {
  const base = { supplierName: "Island Produce", billNo: "45", docDate: "2026-11-25", total: 47 };
  it("matches supplier and bill number, ignoring case and punctuation", () => {
    expect(findDuplicates(base, [{ id: "x", ...base, supplierName: "ISLAND PRODUCE." }], 3).flags[0].code).toBe("DUPLICATE_BILL");
  });
  it("matches the same total within the date window only", () => {
    const other = { id: "y", supplierName: null, billNo: null, docDate: "2026-11-27", total: 47 };
    expect(findDuplicates({ ...base, billNo: null }, [other], 3).flags.map((f) => f.code)).toEqual(["POSSIBLE_DUPLICATE"]);
    expect(findDuplicates({ ...base, billNo: null }, [{ ...other, docDate: "2026-12-05" }], 3).flags).toEqual([]);
    expect(findDuplicates({ ...base, billNo: null }, [{ ...other, total: 47.5 }], 3).flags).toEqual([]);
  });
  it("doesn't match a different supplier with the same total", () => {
    expect(findDuplicates({ ...base, billNo: null }, [{ id: "z", supplierName: "Coral Hardware", billNo: null, docDate: "2026-11-25", total: 47 }], 3).flags).toEqual([]);
  });
});

describe("deleting a business with documents (AUD-02)", () => {
  it("is refused, so originals are never lost", async () => {
    await acceptUpload(db, owner, { name: "a.png", bytes: png });
    await setClientStatus(db, admin, clientId, "paused");
    await expect(deleteClient(db, admin, clientId, "Bay Street Kitchen")).rejects.toThrow(/document/);
    expect(await db.select().from(documents)).toHaveLength(1);
  });
});

describe("receipts as entries (POR-04, POR-07)", () => {
  it("shows a read receipt straight away as Ready, with its lines", async () => {
    const { listEntries, entryStatus } = await import("@/lib/documents");
    const doc = await acceptUpload(db, owner, { name: "a.png", bytes: png });
    expect(entryStatus(doc).label).toBe("Processing");
    const clean = { ...islandProduce(), date: { value: "2026-11-25", confidence: 0.99 } };
    await processDocument(db, doc.id, fake(clean), today);
    const [e] = await listEntries(db, owner, clientId);
    expect(entryStatus(e)).toEqual({ label: "Ready", tone: "ok", reasons: [] });
    expect(e.subtotal).toBe("40.00");
    expect(e.vat).toBe("7.00");
    expect(e.category).toBe("Cost of Goods Sold:Food Cost"); // the chart's own name (EXP-05)
    expect(e.lines.map((l) => l.description)).toEqual(["Tomatoes 3 lb", "Onions 2 lb"]);
  });

  it("says in plain words why a receipt needs a look", async () => {
    const { entryStatus } = await import("@/lib/documents");
    const s = entryStatus({ status: "checking", flags: [{ code: "LOW_CONFIDENCE", field: "total", message: "x" }, { code: "VAT_INFERRED", message: "y" }, { code: "DUPLICATE_FILE", message: "z" }] });
    expect(s.label).toBe("Needs attention");
    expect(s.reasons).toEqual(["The total was hard to read.", "You sent this exact file before."]);
    expect(entryStatus({ status: "checking", flags: [{ code: "VAT_INFERRED", message: "y" }] }).label).toBe("Ready");
    expect(entryStatus({ status: "failed", flags: [] }).label).toBe("Couldn't read");
    // Minor cautions are notes while the amounts add up, and need a look when they don't.
    const minor = [{ code: "LOW_CONFIDENCE", field: "lines.2", message: "x" }, { code: "HANDWRITTEN", message: "h" }];
    expect(entryStatus({ status: "checking", flags: minor }).label).toBe("Ready");
    expect(entryStatus({ status: "checking", flags: [...minor, { code: "LINES_MISMATCH", message: "m" }] }).reasons).toEqual(["Line 3 was hard to read.", "Handwritten: check the amounts and date.", "The items don't add up to the total."]);
  });

  it("fills in entries read before the table existed, and filters by month and search", async () => {
    const { listEntries } = await import("@/lib/documents");
    const a = await acceptUpload(db, owner, { name: "a.png", bytes: png });
    await processDocument(db, a.id, fake(islandProduce()), today);
    await db.update(documents).set({ subtotal: null, vat: null, category: null, lineCount: null });
    const [e] = await listEntries(db, owner, clientId);
    expect(e.subtotal).toBe("40.00");
    expect(e.lineCount).toBe(2);
    expect(await listEntries(db, owner, clientId, { month: "2026-11" })).toHaveLength(1);
    expect(await listEntries(db, owner, clientId, { month: "2026-10" })).toHaveLength(0);
    expect(await listEntries(db, owner, clientId, { q: "island" })).toHaveLength(1);
    expect(await listEntries(db, owner, clientId, { q: "47" })).toHaveLength(1);
    expect(await listEntries(db, owner, clientId, { q: "hardware" })).toHaveLength(0);
    await expect(listEntries(db, otherOwner, clientId)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("deleting receipts (POR-07, AUD-02)", () => {
  it("hides deleted receipts from the business but keeps the original and readings", async () => {
    const { listEntries, deleteDocuments } = await import("@/lib/documents");
    const a = await acceptUpload(db, owner, { name: "a.png", bytes: png });
    await processDocument(db, a.id, fake(islandProduce()), today);
    expect(await deleteDocuments(db, owner, [a.id])).toBe(1);
    expect(await listEntries(db, owner, clientId)).toHaveLength(0);
    expect(await listDocuments(db, owner, clientId)).toHaveLength(0);
    expect(await getDocument(db, owner, a.id)).toBeUndefined();
    expect(await readOriginal(db, owner, a.id)).toBeUndefined();
    // Clerra still has everything.
    const kept = (await getDocument(db, admin, a.id))!;
    expect(kept.deletedAt).not.toBeNull();
    expect(kept.deletedBy).toBe(owner.id);
    expect((await readOriginal(db, admin, a.id))!.bytes.equals(png)).toBe(true);
    expect(await listExtractions(db, admin, a.id)).toHaveLength(1);
    expect((await db.select().from(auditLog)).some((x) => x.action === "delete" && x.objectId === a.id)).toBe(true);
  });

  it("lets the same file be sent again without a duplicate flag", async () => {
    const { deleteDocuments } = await import("@/lib/documents");
    const a = await acceptUpload(db, owner, { name: "a.png", bytes: png });
    await deleteDocuments(db, owner, [a.id]);
    const again = await acceptUpload(db, owner, { name: "a.png", bytes: png });
    expect(again.flags).toEqual([]);
  });

  it("deletes several at once; staff only their own; no one else's", async () => {
    const { deleteDocuments } = await import("@/lib/documents");
    const staff = await addPerson(db, admin, clientId, { name: "Sam", email: "sam@bay.test", role: "staff" });
    const byOwner = await acceptUpload(db, owner, { name: "o.png", bytes: png });
    const byStaff = await acceptUpload(db, staff, { name: "s.png", bytes: Buffer.concat([png, Buffer.from([7])]) });
    await expect(deleteDocuments(db, staff, [byOwner.id])).rejects.toBeInstanceOf(Forbidden);
    await expect(deleteDocuments(db, otherOwner, [byStaff.id])).rejects.toBeInstanceOf(Forbidden);
    expect(await deleteDocuments(db, staff, [byStaff.id])).toBe(1);
    const third = await acceptUpload(db, owner, { name: "t.png", bytes: Buffer.concat([png, Buffer.from([8])]) });
    expect(await deleteDocuments(db, owner, [byOwner.id, third.id, byStaff.id])).toBe(2); // already-deleted one is skipped
    expect(await listDocuments(db, owner, clientId)).toHaveLength(0);
  });

  it("can be restored by an admin", async () => {
    const { deleteDocuments, restoreDocument } = await import("@/lib/documents");
    const a = await acceptUpload(db, owner, { name: "a.png", bytes: png });
    await deleteDocuments(db, owner, [a.id]);
    await expect(restoreDocument(db, owner, a.id)).rejects.toBeInstanceOf(Forbidden);
    await restoreDocument(db, admin, a.id);
    expect(await getDocument(db, owner, a.id)).toBeDefined();
  });
});

describe("fixing entries (POR-05, AUD-02)", () => {
  const edit = {
    supplier: "Island Produce", date: "2026-11-25", billNo: "45", category: "Food Cost", paymentStatus: "paid" as const,
    subtotal: 40, vat: 7, total: 47,
    lines: [{ description: "Tomatoes", quantity: 3, amount: 30 }, { description: "Onions", quantity: 2, amount: 10 }],
  };

  it("saves corrections, re-runs the checks and keeps the model's reading", async () => {
    const { updateEntry, listEntries, entryStatus } = await import("@/lib/documents");
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    const wrong = { ...islandProduce(), total: { value: 74, confidence: 0.5 } };
    await processDocument(db, d.id, fake(wrong), today);
    expect(entryStatus((await getDocument(db, owner, d.id))!).label).toBe("Needs attention");
    await updateEntry(db, owner, d.id, edit);
    const [e] = await listEntries(db, owner, clientId);
    expect(entryStatus(e)).toEqual({ label: "Ready", tone: "ok", reasons: [] });
    expect(e.total).toBe("47.00");
    expect(e.category).toBe("Cost of Goods Sold:Food Cost");
    expect(e.paymentStatus).toBe("paid");
    expect(e.lines.map((l) => l.description)).toEqual(["Tomatoes", "Onions"]);
    expect(e.editedBy).toBe(owner.id);
    const runs = await listExtractions(db, admin, d.id);
    expect(runs).toHaveLength(1);
    expect((runs[0].result as { total: { value: number } }).total.value).toBe(74); // the reading is unchanged
    expect((await db.select().from(auditLog)).some((a) => a.action === "edit" && a.objectId === d.id)).toBe(true);
  });

  it("still flags what's wrong after an edit", async () => {
    const { updateEntry, entryStatus } = await import("@/lib/documents");
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    await processDocument(db, d.id, fake(islandProduce()), today);
    await updateEntry(db, owner, d.id, { ...edit, total: 50 });
    expect(entryStatus((await getDocument(db, owner, d.id))!).reasons).toContain("Subtotal and VAT don't add up to the total.");
  });

  it("lets the business fill in a receipt that couldn't be read", async () => {
    const { updateEntry, entryStatus } = await import("@/lib/documents");
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    for (let i = 0; i < 3; i++) await processDocument(db, d.id, fake("not json"), today);
    expect((await getDocument(db, owner, d.id))!.status).toBe("failed");
    await updateEntry(db, owner, d.id, edit);
    const filled = (await getDocument(db, owner, d.id))!;
    expect(filled.status).toBe("checking");
    expect(entryStatus(filled).label).toBe("Ready");
  });

  it("can be marked as looking right, until it's edited again", async () => {
    const { markLooksRight, updateEntry, entryStatus } = await import("@/lib/documents");
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    await processDocument(db, d.id, fake({ ...islandProduce(), total: { value: 74, confidence: 0.5 } }), today);
    await markLooksRight(db, owner, d.id);
    expect(entryStatus((await getDocument(db, owner, d.id))!).label).toBe("Ready");
    await updateEntry(db, owner, d.id, { ...edit, total: 50 });
    expect(entryStatus((await getDocument(db, owner, d.id))!).label).toBe("Needs attention");
  });

  it("accepts \"No date on this receipt\" without flagging the missing date", async () => {
    const { updateEntry, listEntries, entryStatus } = await import("@/lib/documents");
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    await processDocument(db, d.id, fake({ ...islandProduce(), date: { value: null, confidence: 0 } }), today);
    expect(entryStatus((await getDocument(db, owner, d.id))!).label).toBe("Needs attention");
    await updateEntry(db, owner, d.id, { ...edit, date: null });
    expect(entryStatus((await getDocument(db, owner, d.id))!).label).toBe("Needs attention"); // still missing
    await updateEntry(db, owner, d.id, { ...edit, date: "2026-11-25", noDate: true });
    const [e] = await listEntries(db, owner, clientId);
    expect(e.noDate).toBe(true);
    expect(e.docDate).toBeNull(); // the date is cleared, not kept
    expect(entryStatus(e)).toEqual({ label: "Ready", tone: "ok", reasons: [] });
  });

  it("shows everything, even what was read with low confidence", async () => {
    const { listEntries, entryStatus } = await import("@/lib/documents");
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    await processDocument(db, d.id, fake({ ...islandProduce(), total: { value: 47, confidence: 0.3 } }), today);
    const [e] = await listEntries(db, owner, clientId);
    expect(e.total).toBe("47.00");
    expect(e.lines.length).toBeGreaterThan(0);
    expect(entryStatus(e).tone).toBe("error");
  });

  it("lets Clerra fix entries only for a business that outsourced review, and marks them as Clerra's", async () => {
    const { updateEntry, markLooksRight, listEntries, deleteDocuments } = await import("@/lib/documents");
    const { clients } = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    await processDocument(db, d.id, fake({ ...islandProduce(), date: { value: null, confidence: 0 } }), today);
    await expect(updateEntry(db, admin, d.id, { ...edit, date: "2026-11-25" })).rejects.toBeInstanceOf(Forbidden);
    await expect(markLooksRight(db, admin, d.id)).rejects.toBeInstanceOf(Forbidden);
    await db.update(clients).set({ managedReview: true }).where(eq(clients.id, clientId));
    await updateEntry(db, admin, d.id, { ...edit, date: "2026-11-25" });
    const [e] = await listEntries(db, owner, clientId);
    expect(e.docDate).toBe("2026-11-25");
    expect(e.byClerra).toBe(true);
    expect(e.editedBy).toBe(admin.id); // logged under the person who did it
    expect(await deleteDocuments(db, admin, [d.id])).toBe(1); // admins can remove a document sent by mistake
  });

  it("changes or confirms one field from the statement, and the checks run again", async () => {
    const { changeEntryField, listEntries, entryStatus } = await import("@/lib/documents");
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    await processDocument(db, d.id, fake({ ...islandProduce(), date: { value: null, confidence: 0 }, total: { value: islandProduce().total.value, confidence: 0.4 } }), today);
    let [e] = await listEntries(db, owner, clientId);
    expect(entryStatus(e).reasons.length).toBe(2); // missing date, unsure total
    await expect(changeEntryField(db, owner, d.id, { field: "date" })).rejects.toThrow(/date/); // nothing to confirm
    await changeEntryField(db, owner, d.id, { field: "date", value: "2026-11-24" });
    [e] = await listEntries(db, owner, clientId);
    expect(e.docDate).toBe("2026-11-24");
    expect(entryStatus(e).reasons.length).toBe(1);
    await changeEntryField(db, owner, d.id, { field: "total" }); // confirm as it is
    [e] = await listEntries(db, owner, clientId);
    expect(e.total).toBe(islandProduce().total.value!.toFixed(2));
    expect(entryStatus(e).reasons).toEqual([]);
    expect(entryStatus(e).label).toBe("Ready");
    // other fields keep their reading; the original reading is kept
    expect(e.supplierName).toBe(islandProduce().supplier.value);
    expect((await getDocument(db, owner, d.id))!.status).toBe("checking");
  });

  it("records No date and edits line items from the statement", async () => {
    const { changeEntryField, listEntries } = await import("@/lib/documents");
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    await processDocument(db, d.id, fake({ ...islandProduce(), date: { value: null, confidence: 0 } }), today);
    await changeEntryField(db, owner, d.id, { field: "date", noDate: true });
    await changeEntryField(db, owner, d.id, { field: "lineAmount", line: 0, value: "$1,234.567" });
    await changeEntryField(db, owner, d.id, { field: "lineDescription", line: 0, value: "  Tomatoes, 10 lb " });
    const [e] = await listEntries(db, owner, clientId);
    expect(e.noDate).toBe(true);
    expect(e.lines[0]).toMatchObject({ plain: "Tomatoes, 10 lb", description: "Tomatoes 3 lb", amount: 1234.57, confidence: 1 }); // the printed text is kept
    await expect(changeEntryField(db, owner, d.id, { field: "total", value: "abc" })).rejects.toThrow(/amount/);
    await expect(changeEntryField(db, owner, d.id, { field: "lineAmount", line: 99, value: 1 })).rejects.toThrow();
  });

  it("lets a Clerra admin upload for a business, recorded under the admin", async () => {
    const { listEntries } = await import("@/lib/documents");
    await expect(acceptUpload(db, admin, { name: "a.png", bytes: png })).rejects.toBeInstanceOf(Forbidden); // which business?
    const d = await acceptUpload(db, admin, { name: "a.png", bytes: png }, "upload", clientId);
    expect(d.clientId).toBe(clientId);
    expect(d.uploadedBy).toBe(admin.id);
    expect((await listEntries(db, owner, clientId)).map((e) => e.id)).toContain(d.id);
    // The business's own people can't send to another business
    await expect(acceptUpload(db, owner, { name: "a.png", bytes: png }, "upload", "00000000-0000-0000-0000-000000000000")).rejects.toBeInstanceOf(Forbidden);
  });

  it("recognises the supplier from the business's earlier documents (EXT-07)", async () => {
    const { listEntries, entryStatus } = await import("@/lib/documents");
    const base = islandProduce();
    const first = await acceptUpload(db, owner, { name: "1.png", bytes: png });
    await processDocument(db, first.id, fake(base), today);
    const misread = await acceptUpload(db, owner, { name: "2.png", bytes: Buffer.concat([png, Buffer.from([1])]) });
    await processDocument(db, misread.id, fake({ ...base, bill_no: { value: "IP-19", confidence: 0.95 }, supplier: { value: "ISLAND PRODUCE LIMITED", confidence: 0.9 } }), today);
    const unnamed = await acceptUpload(db, owner, { name: "3.png", bytes: Buffer.concat([png, Buffer.from([2])]) });
    await processDocument(db, unnamed.id, fake({ ...base, bill_no: { value: "IP-10", confidence: 0.95 }, supplier: { value: null, confidence: 0 } }), today);
    const rows = await listEntries(db, owner, clientId);
    const by = (id: string) => rows.find((r) => r.id === id)!;
    expect(by(misread.id).supplierName).toBe(base.supplier.value);
    expect(by(unnamed.id).supplierName).toBe(base.supplier.value);
    expect(entryStatus(by(unnamed.id)).reasons).toContain("Check the supplier: we matched it from your earlier receipts.");
  });

  it("exports ready bills, marks them Exported, and offers them again after a change (EXP-04)", async () => {
    const { listEntries, entryStatus, changeEntryField } = await import("@/lib/documents");
    const { planExport, recordExport, buildExport } = await import("@/lib/exports");
    const period = { year: 2026, month: 11 } as const;
    const ok = await acceptUpload(db, owner, { name: "ok.png", bytes: png });
    await processDocument(db, ok.id, fake(islandProduce()), today);
    const bad = await acceptUpload(db, owner, { name: "bad.png", bytes: Buffer.concat([png, Buffer.from([9])]) });
    await processDocument(db, bad.id, fake({ ...islandProduce(), bill_no: { value: "46", confidence: 0.95 }, total: { value: null, confidence: 0 } }), today);
    let plan = await planExport(db, owner, clientId, { period, onlyNew: true });
    expect(plan.bills.map((b) => b.id)).toEqual([ok.id]);
    expect(plan.counts).toMatchObject({ ready: 1, attention: 1 });
    const { rows } = buildExport("qbo", plan.bills, plan.tax);
    await recordExport(db, owner, clientId, { format: "qbo", period: "November 2026", fileName: "x.csv", bills: plan.bills, rows });
    const status = async (id: string) => entryStatus((await listEntries(db, owner, clientId)).find((e) => e.id === id)!).label;
    expect(await status(ok.id)).toBe("Exported");
    expect((await planExport(db, owner, clientId, { period, onlyNew: true })).bills).toHaveLength(0);
    expect((await planExport(db, owner, clientId, { period, onlyNew: false })).bills).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 5));
    await expect(changeEntryField(db, owner, ok.id, { field: "category", value: "Office party" })).rejects.toThrow(/chart of accounts/);
    await changeEntryField(db, owner, ok.id, { field: "category", value: "kitchen supply" });
    expect(await status(ok.id)).toBe("Ready");
    plan = await planExport(db, owner, clientId, { period, onlyNew: true });
    expect(plan.bills[0]?.category).toBe("Kitchen Supplies");
  });

  it("learns a supplier's month-first dates and reads ambiguous ones that way (EXT-08)", async () => {
    const { listEntries } = await import("@/lib/documents");
    const base = islandProduce();
    const first = await acceptUpload(db, owner, { name: "1.png", bytes: Buffer.concat([png, Buffer.from([31])]) });
    await processDocument(db, first.id, fake({ ...base, date: { value: "2026-11-28", confidence: 0.95 }, date_as_printed: "11/28/2026" }), today);
    const next = await acceptUpload(db, owner, { name: "2.png", bytes: Buffer.concat([png, Buffer.from([32])]) });
    await processDocument(db, next.id, fake({ ...base, bill_no: { value: "46", confidence: 0.95 }, date: { value: "2026-05-11", confidence: 0.8 }, date_as_printed: "11/05/2026" }), today);
    const e = (await listEntries(db, owner, clientId)).find((x) => x.id === next.id)!;
    expect(e.docDate).toBe("2026-11-05");
  });

  it("only the business can edit its own entries", async () => {
    const { updateEntry, markLooksRight } = await import("@/lib/documents");
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    await processDocument(db, d.id, fake(islandProduce()), today);
    await expect(updateEntry(db, otherOwner, d.id, edit)).rejects.toBeInstanceOf(Forbidden);
    await expect(markLooksRight(db, otherOwner, d.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(updateEntry(db, admin, d.id, edit)).rejects.toBeInstanceOf(Forbidden);
  });

  it("shows up to two reasons in a row, else a count", async () => {
    const { rowReasons } = await import("@/components/app/format");
    const r = (reasons: string[]) => rowReasons({ status: { label: "Needs attention", tone: "warn", reasons } });
    expect(r([])).toBeNull();
    expect(r(["A.", "B."])).toBe("A. · B.");
    expect(r(["A.", "B.", "C."])).toBe("3 things need attention");
  });
});

describe("second chance for receipts that couldn't be read (EXT-03)", () => {
  it("reads a failed receipt from its saved reply with the improved reader, without calling the model", async () => {
    const { salvageFailed, entryStatus } = await import("@/lib/documents");
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    // A reply the old reader refused: a day-first date and text amounts.
    const loose = { ...islandProduce(), date: { value: "25/11/2026", confidence: 0.9 }, total: { value: "$47.00", confidence: 0.95 } };
    for (let i = 0; i < 3; i++) await processDocument(db, d.id, fake(loose), today);
    // With the improved reader it reads first time; to test the second chance, mark it as failed by the old reader.
    await db.update(documents).set({ status: "failed", checksVersion: 0, attempts: 3 });
    const runsBefore = (await listExtractions(db, admin, d.id)).length;
    expect(await salvageFailed(db)).toBe(1);
    const doc = (await getDocument(db, owner, d.id))!;
    expect(doc.status).toBe("checking");
    expect(doc.docDate).toBe("2026-11-25");
    expect(doc.total).toBe("47.00");
    expect(entryStatus(doc).label).not.toBe("Couldn't read");
    const runs = await listExtractions(db, admin, d.id);
    expect(runs).toHaveLength(runsBefore + 1); // a new record; earlier ones kept
    expect(runs[0].inputTokens).toBe(0);
  });

  it("gives a failed receipt whose replies still don't read one more try with the model", async () => {
    const { salvageFailed } = await import("@/lib/documents");
    const d = await acceptUpload(db, owner, { name: "d.png", bytes: png });
    for (let i = 0; i < 3; i++) await processDocument(db, d.id, fake("I can't read this"), today);
    await db.update(documents).set({ checksVersion: 0 });
    expect(await salvageFailed(db)).toBe(0);
    const doc = (await getDocument(db, owner, d.id))!;
    expect(doc.status).toBe("received");
    await processDocument(db, d.id, fake(islandProduce()), today);
    expect((await getDocument(db, owner, d.id))!.status).toBe("checking");
    expect(await salvageFailed(db)).toBe(0); // only once
  });

  it("doesn't repeat a reply that was cut off for being too long, and says so", async () => {
    const { runExtraction } = await import("@/lib/extract/run");
    let calls = 0;
    const cut = { id: "fake", model: "fake-1", async call() { calls++; return { text: '{"is_receipt": true, "lines": [', inputTokens: 1, outputTokens: 16000, cutOff: true }; } };
    const res = await runExtraction(cut, { name: "a.png", mimeType: "image/jpeg", base64: "x" });
    expect(calls).toBe(1);
    expect(res.error).toMatch(/cut off/);
  });
});

describe("learning from corrections (EXT-09)", () => {
  const promptFake = (reply: unknown) => {
    const p = {
      id: "fake",
      model: "fake-1",
      prompts: [] as string[],
      async call(_file: unknown, _system: string, turns: { text: string }[]) {
        p.prompts.push(turns[0].text);
        return { text: JSON.stringify(reply), inputTokens: 100, outputTokens: 50 };
      },
    };
    return p;
  };
  const upload = async (n: number) => acceptUpload(db, owner, { name: `r${n}.png`, bytes: Buffer.concat([png, Buffer.from([n])]) });
  // Bills a few weeks apart, so none looks like a copy of another.
  const bill = (n: number) => ({
    ...islandProduce(),
    bill_no: { value: String(100 + n), confidence: 0.97 },
    date: { value: new Date(Date.UTC(2026, 7, 1) + n * 12 * 86_400_000).toISOString().slice(0, 10), confidence: 0.97 },
  });

  it("words the supplier's next bill the way the business corrected it, and tells the model", async () => {
    const { changeEntryField, listEntries } = await import("@/lib/documents");
    const { listLessons } = await import("@/lib/learning");
    const first = await upload(1);
    await processDocument(db, first.id, fake(bill(1)), today);
    await changeEntryField(db, owner, first.id, { field: "lineDescription", line: 0, value: "3 lb tomatoes" });
    const lessons = await listLessons(db, owner, clientId);
    expect(lessons).toEqual([expect.objectContaining({ kind: "wording", printed: "Tomatoes 3 lb", corrected: "3 lb tomatoes", supplierName: "Island Produce" })]);

    const second = await upload(2);
    const model = promptFake(bill(2));
    await processDocument(db, second.id, model as unknown as Provider, today);
    expect(model.prompts[0]).toContain('"Tomatoes 3 lb" means "3 lb tomatoes"');
    const e = (await listEntries(db, owner, clientId)).find((x) => x.id === second.id)!;
    expect(e.lines[0].plain).toBe("3 lb tomatoes");
    // Another business never sees it.
    expect(await listLessons(db, otherOwner, otherOwner.clientId!)).toEqual([]);
  });

  it("trusts a supplier after 5 accepted bills left as read, so a fairly sure total isn't flagged", async () => {
    const { markLooksRight, listEntries, entryStatus, changeEntryField } = await import("@/lib/documents");
    for (let n = 1; n <= 5; n++) {
      const d = await upload(n);
      await processDocument(db, d.id, fake(bill(n)), today);
      await markLooksRight(db, owner, d.id);
    }
    const { learnedOverview } = await import("@/lib/documents");
    expect(await learnedOverview(db, owner, clientId)).toEqual([expect.objectContaining({ name: "Island Produce", trusted: true, streak: 5 })]);
    await expect(learnedOverview(db, otherOwner, clientId)).rejects.toBeInstanceOf(Forbidden);
    const unsure = { ...bill(6), total: { value: 47, confidence: 0.7 } };
    const sixth = await upload(6);
    await processDocument(db, sixth.id, fake(unsure), today);
    let e = (await listEntries(db, owner, clientId)).find((x) => x.id === sixth.id)!;
    expect(entryStatus(e).reasons).toEqual([]);
    expect(entryStatus(e).label).toBe("Ready");

    // A correction on the next accepted bill ends the run of trust.
    await changeEntryField(db, owner, sixth.id, { field: "total", value: 74 });
    const seventh = await upload(7);
    await processDocument(db, seventh.id, fake(unsure), today);
    e = (await listEntries(db, owner, clientId)).find((x) => x.id === seventh.id)!;
    expect(entryStatus(e).label).not.toBe("Ready");
  });

  it("lets the owner remove a lesson, not their staff; removing is logged", async () => {
    const { changeEntryField } = await import("@/lib/documents");
    const { listLessons, removeLesson } = await import("@/lib/learning");
    const staff = await addPerson(db, admin, clientId, { name: "Kim", email: "kim@bay.test", role: "staff" });
    const d = await upload(1);
    await processDocument(db, d.id, fake(bill(1)), today);
    await changeEntryField(db, owner, d.id, { field: "lineDescription", line: 1, value: "2 lb onions" });
    const [l] = await listLessons(db, owner, clientId);
    await expect(removeLesson(db, staff, l.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(removeLesson(db, otherOwner, l.id)).rejects.toBeInstanceOf(Forbidden);
    await removeLesson(db, owner, l.id);
    expect(await listLessons(db, owner, clientId)).toEqual([]);
    expect((await db.select().from(auditLog)).some((a) => a.objectType === "supplier_lesson" && a.action === "remove")).toBe(true);
  });
});

describe("re-checks after an update never break the page (NFR-01)", () => {
  it("lists entries when an older saved reading lacks fields, and when a business entry is in an older shape", async () => {
    const { listEntries, CHECKS_VERSION } = await import("@/lib/documents");
    const { eq } = await import("drizzle-orm");
    const a = await acceptUpload(db, owner, { name: "old1.png", bytes: Buffer.concat([png, Buffer.from([1])]) });
    const b = await acceptUpload(db, owner, { name: "old2.png", bytes: Buffer.concat([png, Buffer.from([2])]) });
    await processDocument(db, a.id, fake(islandProduce()), today);
    await processDocument(db, b.id, fake(islandProduce()), today);
    // Saved by an older version: no bill number, no lines; an entry with no lines either.
    const old = { ...islandProduce() } as Record<string, unknown>;
    delete old.bill_no;
    delete old.lines;
    await db.update(extractions).set({ result: old as never }).where(eq(extractions.documentId, a.id));
    await db.update(documents).set({ entry: old as never, checksVersion: 1 }).where(eq(documents.id, b.id));
    await db.update(documents).set({ checksVersion: 1 }).where(eq(documents.id, a.id));
    const entries = await listEntries(db, owner, clientId);
    expect(entries.map((e) => e.id).sort()).toEqual([a.id, b.id].sort());
    const [row] = await db.select().from(documents).where(eq(documents.id, b.id));
    expect(row.checksVersion).toBe(CHECKS_VERSION);
  });

  it("re-checks many saved readings in one visit by loading the business's history once", async () => {
    const { listEntries, CHECKS_VERSION } = await import("@/lib/documents");
    const { eq } = await import("drizzle-orm");
    for (let n = 1; n <= 30; n++) {
      const d = await acceptUpload(db, owner, { name: `m${n}.png`, bytes: Buffer.concat([png, Buffer.from([n, 7])]) });
      await processDocument(db, d.id, fake({ ...islandProduce(), bill_no: { value: String(500 + n), confidence: 0.97 } }), today);
    }
    await db.update(documents).set({ checksVersion: 1 }).where(eq(documents.clientId, clientId));
    const started = Date.now();
    await listEntries(db, owner, clientId);
    expect(Date.now() - started).toBeLessThan(10_000);
    const rows = await db.select({ v: documents.checksVersion }).from(documents).where(eq(documents.clientId, clientId));
    expect(rows.every((r) => r.v === CHECKS_VERSION)).toBe(true);
  });
});
