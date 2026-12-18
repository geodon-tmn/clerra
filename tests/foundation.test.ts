import { beforeEach, describe, expect, it } from "vitest";
import { testDb, type Database } from "@/db";
import { createLoginToken, redeemLoginToken, userForSession, endSession, homeFor } from "@/lib/auth/core";
import { addPerson, createClient, Forbidden, getClient, importList, listClients, listImported, readiness, setClientStatus, getSettings, updateSettings } from "@/lib/clients";
import type { User } from "@/db/schema";

let db: Database;
let admin: User;
const base = { vatRegistered: true, currency: "BBD" as const, booksType: "qbo" as const, approvalMode: "client_approves" as const };

beforeEach(async () => {
  db = (await testDb()) as unknown as Database;
  const t = await createLoginToken(db, "Boss@Clerra.test", "boss@clerra.test");
  admin = t!.user;
});

describe("sign-in (POR-01)", () => {
  it("creates the first admin from ADMIN_EMAIL, case-insensitively", () => {
    expect(admin.role).toBe("admin");
    expect(admin.email).toBe("boss@clerra.test");
  });

  it("gives no token for unknown emails", async () => {
    expect(await createLoginToken(db, "stranger@x.test", "boss@clerra.test")).toBeNull();
  });

  it("redeems a link once, opens a session, and signs out", async () => {
    const t = await createLoginToken(db, "boss@clerra.test", "boss@clerra.test");
    const s = await redeemLoginToken(db, t!.token);
    expect(s).not.toBeNull();
    expect(await redeemLoginToken(db, t!.token)).toBeNull(); // single use
    expect((await userForSession(db, s!.sessionToken))?.id).toBe(admin.id);
    await endSession(db, s!.sessionToken);
    expect(await userForSession(db, s!.sessionToken)).toBeNull();
  });

  it("rejects a wrong token", async () => {
    expect(await redeemLoginToken(db, "not-a-token")).toBeNull();
  });

  it("sends staff to the admin portal and owners to the app", () => {
    expect(homeFor("admin")).toBe("/admin");
    expect(homeFor("owner")).toBe("/app");
  });
});

describe("businesses and scoping (ADM-01, ADM-06, NFR-03)", () => {
  it("lets an owner see only their own business", async () => {
    const a = await createClient(db, admin, { ...base, name: "Bay Street Kitchen" });
    const b = await createClient(db, admin, { ...base, name: "Coral Hardware" });
    const owner = await addPerson(db, admin, a.id, { name: "Dana", email: "dana@bay.test", role: "owner" });
    expect((await listClients(db, owner)).map((c) => c.name)).toEqual(["Bay Street Kitchen"]);
    expect((await listClients(db, admin)).length).toBe(2);
    await expect(getClient(db, owner, b.id)).rejects.toBeInstanceOf(Forbidden);
  });

  it("only lets the admin enrol businesses and add people (ADM-07)", async () => {
    const a = await createClient(db, admin, { ...base, name: "Bay Street Kitchen" });
    const owner = await addPerson(db, admin, a.id, { name: "Dana", email: "dana@bay.test", role: "owner" });
    await expect(createClient(db, owner, { ...base, name: "Sneaky" })).rejects.toBeInstanceOf(Forbidden);
    await expect(addPerson(db, owner, a.id, { name: "X", email: "x@x.test", role: "staff" })).rejects.toBeInstanceOf(Forbidden);
  });

  it("refuses a second account with the same email", async () => {
    const a = await createClient(db, admin, { ...base, name: "Bay Street Kitchen" });
    await addPerson(db, admin, a.id, { name: "Dana", email: "dana@bay.test", role: "owner" });
    await expect(addPerson(db, admin, a.id, { name: "Dana 2", email: "DANA@bay.test", role: "staff" })).rejects.toThrow(/already/);
  });

  it("won't activate until an owner, accounts and tax codes exist", async () => {
    const a = await createClient(db, admin, { ...base, name: "Bay Street Kitchen" });
    expect((await readiness(db, admin, a.id)).missing).toHaveLength(3);
    await expect(setClientStatus(db, admin, a.id, "active")).rejects.toThrow(/owner/);
    await addPerson(db, admin, a.id, { name: "Dana", email: "dana@bay.test", role: "owner" });
    await importList(db, admin, a.id, "accounts", [{ name: "5000-2 Cost of Goods Sold:Food and Beverage Cost" }]);
    await importList(db, admin, a.id, "taxCodes", [{ name: "17.5%", rate: 0.175 }]);
    await setClientStatus(db, admin, a.id, "active");
    expect((await getClient(db, admin, a.id))?.status).toBe("active");
  });

  it("keeps imported names exactly and skips ones already there (SUP-01)", async () => {
    const a = await createClient(db, admin, { ...base, name: "Bay Street Kitchen" });
    expect(await importList(db, admin, a.id, "suppliers", [{ name: "L.A. Produce" }, { name: "Lashley & Waithe Fish Processors" }])).toEqual({ added: 2, kept: 0 });
    expect(await importList(db, admin, a.id, "suppliers", [{ name: "L.A. Produce" }, { name: "R.L. Seale" }])).toEqual({ added: 1, kept: 1 });
    expect((await listImported(db, admin, a.id)).suppliers.map((s) => s.name)).toEqual(["L.A. Produce", "Lashley & Waithe Fish Processors", "R.L. Seale"]);
  });
});

describe("settings (ADM-05)", () => {
  it("starts at 17.5% VAT and saves changes", async () => {
    expect(Number((await getSettings(db)).vatRate)).toBe(0.175);
    await updateSettings(db, admin, { vatRatePercent: 15, confidenceThreshold: 0.9, duplicateWindowDays: 5, billNumberRule: "date_only" });
    const s = await getSettings(db);
    expect(Number(s.vatRate)).toBe(0.15);
    expect(s.duplicateWindowDays).toBe(5);
  });
});
