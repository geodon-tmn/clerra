import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { testDb, type Database } from "@/db";
import { auditLog, clients, documents, extractions, leads, supplierLessons, suppliers, users, type User } from "@/db/schema";
import { createLoginToken } from "@/lib/auth/core";
import { addPerson, addStarterAccounts, addStarterTaxCodes, createClient, setClientStatus } from "@/lib/clients";
import { acceptUpload, changeEntryField, deleteDocuments, processDocument } from "@/lib/documents";
import { closeClient, eraseClient, eraseDocuments, EraseError, eraseExpired, reopenClient } from "@/lib/erase";
import type { Provider } from "@/lib/extract/providers/types";
import { fileStore, memoryStore, setFileStore } from "@/lib/files";
import { LEGAL } from "@/lib/legal";
import { islandProduce } from "./fixtures";

let db: Database;
let admin: User;
let owner: User;
let clientId: string;
const png = readFileSync("test-data/samples/island-produce.png");
const today = new Date("2026-11-28T12:00:00Z");
const fake: Provider = {
  id: "fake",
  model: "fake-1",
  async call() {
    return { text: JSON.stringify(islandProduce()), inputTokens: 100, outputTokens: 50 };
  },
} as unknown as Provider;

const exists = async (key: string) => fileStore().get(key).then(() => true, () => false);

async function business(name: string, email: string) {
  const c = await createClient(db, admin, { name, vatRegistered: true, currency: "BBD", booksType: "qbo", approvalMode: "client_approves" });
  const o = await addPerson(db, admin, c.id, { name: "Owner", email, role: "owner" });
  await addStarterAccounts(db, admin, c.id, "food");
  await addStarterTaxCodes(db, admin, c.id);
  await setClientStatus(db, admin, c.id, "active");
  return { c, o };
}

async function document(n: number, who = owner) {
  const d = await acceptUpload(db, who, { name: `r${n}.png`, bytes: Buffer.concat([png, Buffer.from([n])]) });
  await processDocument(db, d.id, fake, today);
  await fileStore().put(`previews/${d.id}-320.jpg`, Buffer.from("preview"));
  return d;
}

beforeEach(async () => {
  setFileStore(memoryStore());
  db = (await testDb()) as unknown as Database;
  admin = (await createLoginToken(db, "boss@clerra.test", "boss@clerra.test"))!.user;
  const b = await business("Bay Street Kitchen", "dana@bay.test");
  owner = b.o;
  clientId = b.c.id;
});

describe("erasing a document (WEB-05)", () => {
  it("removes the file, previews, readings and entry, and blanks its audit details", async () => {
    const d = await document(1);
    await changeEntryField(db, owner, d.id, { field: "total", value: 48 });
    await expect(eraseDocuments(db, admin, [d.id], "Owner asked")).rejects.toBeInstanceOf(EraseError); // not deleted yet
    await deleteDocuments(db, owner, [d.id]);
    await expect(eraseDocuments(db, owner, [d.id], "Owner asked")).rejects.toBeInstanceOf(EraseError); // admins only
    await expect(eraseDocuments(db, admin, [d.id], " ")).rejects.toBeInstanceOf(EraseError); // a reason is needed
    expect(await eraseDocuments(db, admin, [d.id], "Owner asked")).toBe(1);

    expect(await db.select().from(documents).where(eq(documents.id, d.id))).toEqual([]);
    expect(await db.select().from(extractions).where(eq(extractions.documentId, d.id))).toEqual([]);
    expect(await exists(d.storageKey)).toBe(false);
    expect(await exists(`previews/${d.id}-320.jpg`)).toBe(false);
    const trail = await db.select().from(auditLog).where(eq(auditLog.objectId, d.id));
    expect(trail.filter((a) => a.action !== "erase").every((a) => a.oldValue === null && a.newValue === null)).toBe(true);
    expect(trail.find((a) => a.action === "erase")?.newValue).toEqual({ reason: "Owner asked" });
  });
});

describe("erasing a business (WEB-05)", () => {
  it("erases everything it has and leaves other businesses alone", async () => {
    const other = await business("Island Grill", "kim@grill.test");
    const theirs = await document(9, other.o);
    const d = await document(1);
    await document(2);
    await changeEntryField(db, owner, d.id, { field: "lineDescription", line: 0, value: "3 lb tomatoes" });
    await db.insert(leads).values({ businessName: "Bay Street Kitchen", contactName: "Dana", email: "dana@bay.test", booksUsed: "qbo", receiptsPerMonth: "25_75", clientId });
    expect((await db.select().from(supplierLessons)).length).toBe(1);

    await expect(eraseClient(db, admin, clientId, "Wrong Name", "Owner asked")).rejects.toBeInstanceOf(EraseError);
    await expect(eraseClient(db, owner, clientId, "Bay Street Kitchen", "Owner asked")).rejects.toBeInstanceOf(EraseError);
    expect(await eraseClient(db, admin, clientId, "bay street kitchen", "Owner asked")).toEqual({ documents: 2, people: 1 });

    expect(await db.select().from(clients).where(eq(clients.id, clientId))).toEqual([]);
    expect(await db.select().from(documents).where(eq(documents.clientId, clientId))).toEqual([]);
    expect(await db.select().from(users).where(eq(users.email, "dana@bay.test"))).toEqual([]);
    expect(await db.select().from(suppliers).where(eq(suppliers.clientId, clientId))).toEqual([]);
    expect(await db.select().from(supplierLessons)).toEqual([]);
    expect(await db.select().from(leads)).toEqual([]);
    expect(await exists(d.storageKey)).toBe(false);
    const trail = await db.select().from(auditLog).where(eq(auditLog.clientId, clientId));
    expect(trail.filter((a) => a.action !== "erase").every((a) => a.oldValue === null && a.newValue === null)).toBe(true);
    expect(trail.find((a) => a.objectType === "client" && a.action === "erase")?.newValue).toEqual({ documents: 2, people: 1, reason: "Owner asked" });

    // The other business is untouched.
    expect(await exists(theirs.storageKey)).toBe(true);
    expect(await db.select().from(documents).where(eq(documents.id, theirs.id))).toHaveLength(1);
  });

  it("erases a closed account after the retention period, not before, and not once reopened", async () => {
    await document(1);
    await closeClient(db, admin, clientId);
    const [c] = await db.select().from(clients).where(eq(clients.id, clientId));
    expect(c.status).toBe("paused");
    const day = 86_400_000;
    expect(await eraseExpired(db, new Date(c.closedAt!.getTime() + (LEGAL.closedAccountDays - 1) * day))).toMatchObject({ businesses: 0 });
    await reopenClient(db, admin, clientId);
    expect(await eraseExpired(db, new Date(c.closedAt!.getTime() + (LEGAL.closedAccountDays + 1) * day))).toMatchObject({ businesses: 0 });
    await closeClient(db, admin, clientId);
    const [again] = await db.select().from(clients).where(eq(clients.id, clientId));
    expect(await eraseExpired(db, new Date(again.closedAt!.getTime() + (LEGAL.closedAccountDays + 1) * day))).toMatchObject({ businesses: 1 });
    expect(await db.select().from(clients).where(eq(clients.id, clientId))).toEqual([]);
  });

  it("removes sign-up requests that never became an account after the set months", async () => {
    await db.insert(leads).values({ businessName: "Old Shop", contactName: "A", email: "a@old.test", booksUsed: "qbo", receiptsPerMonth: "25_75" });
    const later = new Date();
    later.setMonth(later.getMonth() + LEGAL.leadMonths + 1);
    expect(await eraseExpired(db, later)).toMatchObject({ signups: 1 });
  });
});
