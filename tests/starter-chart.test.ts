import { beforeEach, describe, expect, it } from "vitest";
import { testDb, type Database } from "@/db";
import type { User } from "@/db/schema";
import { createLoginToken } from "@/lib/auth/core";
import { addPerson, addStarterAccounts, addStarterTaxCodes, createClient, Forbidden, importList, listImported, readiness } from "@/lib/clients";
import { chartCsv, STARTER_KINDS, starterChart, starterTaxCodes } from "@/lib/starter-chart";

let db: Database;
let admin: User;
let clientId: string;

beforeEach(async () => {
  db = (await testDb()) as unknown as Database;
  admin = (await createLoginToken(db, "boss@clerra.test", "boss@clerra.test"))!.user;
  clientId = (await createClient(db, admin, { name: "Bay Street Kitchen", vatRegistered: true, currency: "BBD", booksType: "qbo", approvalMode: "client_approves" })).id;
});

describe("starter chart of accounts (SUP-04)", () => {
  it("has no duplicates, and every sub-account has its parent", () => {
    for (const [kind] of STARTER_KINDS) {
      const chart = starterChart(kind);
      const names = chart.map((a) => a.name);
      expect(new Set(names).size).toBe(names.length);
      for (const n of names.filter((n) => n.includes(":"))) expect(names).toContain(n.split(":")[0]);
    }
    expect(starterChart("food").map((a) => a.name)).toContain("Cost of Goods Sold:Food Cost");
  });

  it("adds starter accounts marked as starter, keeping imported ones", async () => {
    await importList(db, admin, clientId, "accounts", [{ name: "Rent", type: "Expenses" }, { name: "Own Account", type: "Expenses" }]);
    const r = await addStarterAccounts(db, admin, clientId, "food");
    expect(r.kept).toBe(1); // Rent was already there
    const { accounts } = await listImported(db, admin, clientId);
    expect(accounts.find((a) => a.fullName === "Rent")?.source).toBe("imported");
    expect(accounts.find((a) => a.fullName === "Own Account")?.source).toBe("imported");
    expect(accounts.find((a) => a.fullName === "Cooking Gas")?.source).toBe("starter");
    expect((await readiness(db, admin, clientId)).accounts).toBe(accounts.length);
  });

  it("adds the standard VAT codes from settings", async () => {
    expect(starterTaxCodes(0.175).map((t) => t.name)).toEqual(["No VAT (0%)", "17.5%"]);
    await addStarterTaxCodes(db, admin, clientId);
    const { taxCodes } = await listImported(db, admin, clientId);
    expect(taxCodes.map((t) => [t.name, Number(t.rate), t.source])).toEqual(
      expect.arrayContaining([["No VAT (0%)", 0, "starter"], ["17.5%", 0.175, "starter"]]),
    );
  });

  it("only admins can add them", async () => {
    const owner = await addPerson(db, admin, clientId, { name: "Dana", email: "dana@x.test", role: "owner" });
    await expect(addStarterAccounts(db, owner, clientId, "general")).rejects.toBeInstanceOf(Forbidden);
    await expect(addStarterTaxCodes(db, owner, clientId)).rejects.toBeInstanceOf(Forbidden);
  });

  it("writes a CSV the books can import", () => {
    expect(chartCsv([{ fullName: "Utilities:Electricity", type: "Expenses" }, { fullName: 'Say "hi", ok', type: null }])).toBe(
      'Account Name,Type\r\nUtilities:Electricity,Expenses\r\n"Say ""hi"", ok",\r\n',
    );
  });
});
