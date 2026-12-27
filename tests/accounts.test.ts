import { describe, expect, it } from "vitest";
import { applyAccounts, chartName, learnedAccount, plainLine } from "@/lib/extract/accounts";
import { chartNote } from "@/lib/extract/run";
import { runChecks } from "@/lib/extract/checks";
import { parseImport } from "@/lib/imports";
import { islandProduce } from "./fixtures";

// As the tester's QuickBooks lists them.
const chart = [
  "5000-2 Cost of Goods Sold:Food and Beverage Cost",
  "5000-3 Cost of Goods Sold:Liquor Cost",
  "6230-1 Repairs and Maintenance:Bar and Restaurant Supplies",
  "6150 Contracted Services",
  "6400 Utilities:Electricity",
  "6410 Utilities:Water",
];

describe("accounts exactly as the chart names them (EXP-05)", () => {
  it("finds the chart's name from the number-less name, the last part, or small differences", () => {
    expect(chartName("Cost of Goods Sold:Food and Beverage Cost", chart)).toBe("5000-2 Cost of Goods Sold:Food and Beverage Cost");
    expect(chartName("Food and beverage cost", chart)).toBe("5000-2 Cost of Goods Sold:Food and Beverage Cost");
    expect(chartName("Contracted Service", chart)).toBe("6150 Contracted Services");
    expect(chartName("bar and restaurant supply", chart)).toBe("6230-1 Repairs and Maintenance:Bar and Restaurant Supplies");
    expect(chartName("6150 Contracted Services", chart)).toBe("6150 Contracted Services");
  });

  it("won't guess between similar accounts or invent one", () => {
    expect(chartName("Utilities", chart)).toBeNull(); // Electricity or Water?
    expect(chartName("Office party", chart)).toBeNull();
    expect(chartName("Beverage cost", ["Cost of Goods Sold:Food Cost", "Cost of Goods Sold:Beverage Cost"])).toBe("Cost of Goods Sold:Beverage Cost");
    expect(chartName("Food and beverage cost", ["Cost of Goods Sold:Food Cost", "Cost of Goods Sold:Beverage Cost"])).toBeNull();
  });

  it("uses the account the supplier's bills were confirmed under, once it's clear", () => {
    expect(learnedAccount(["6150 Contracted Services", "6150 Contracted Services", "6400 Utilities:Electricity"])).toBe("6150 Contracted Services");
    expect(learnedAccount(["6150 Contracted Services"])).toBeNull(); // once isn't a habit
    expect(learnedAccount(["6150 Contracted Services", "6150 Contracted Services", "6400 Utilities:Electricity", "6400 Utilities:Electricity"])).toBeNull();
    const e = applyAccounts({ ...islandProduce(), suggested_category: { value: "Food Cost", confidence: 0.8 } }, chart, "5000-3 Cost of Goods Sold:Liquor Cost");
    expect(e.suggested_category).toEqual({ value: "5000-3 Cost of Goods Sold:Liquor Cost", confidence: 0.9 });
    expect(e.account_status).toBe("learned");
  });

  it("shows an account that isn't in the chart in red, before it reaches QuickBooks", () => {
    const e = applyAccounts({ ...islandProduce(), suggested_category: { value: "Groceries", confidence: 0.8 } }, chart, null);
    expect(e.account_status).toBe("unmatched");
    expect(runChecks(e).map((f) => f.code)).toContain("ACCOUNT_NOT_IN_CHART");
    const ok = applyAccounts({ ...islandProduce(), suggested_category: { value: "Food and Beverage Cost", confidence: 0.8 } }, chart, null);
    expect(runChecks(ok).map((f) => f.code)).not.toContain("ACCOUNT_NOT_IN_CHART");
  });

  it("gives a line its own account only when it differs from the bill's", () => {
    const base = islandProduce();
    const e = applyAccounts(
      { ...base, suggested_category: { value: "Food and Beverage Cost", confidence: 0.9 }, lines: [{ ...base.lines[0], account: "Bar and Restaurant Supplies" }, { ...base.lines[1], account: "Food and beverage cost" }] },
      chart,
      null,
    );
    expect(e.lines.map((l) => l.account)).toEqual(["6230-1 Repairs and Maintenance:Bar and Restaurant Supplies", null]);
  });

  it("tells the model the chart", () => {
    expect(chartNote(chart)).toContain("- 5000-2 Cost of Goods Sold:Food and Beverage Cost");
    expect(chartNote([])).toBe("");
  });

  it("imports account numbers from their own column the way QuickBooks lists them", () => {
    const csv = "Account List\n\nNumber,Full name,Type\n5000-2,Cost of Goods Sold:Food and Beverage Cost,Cost of Goods Sold\n6150,Contracted Services,Expenses\n,Ask My Accountant,Expenses\n";
    expect(parseImport(csv, "accounts").rows.map((r) => r.name)).toEqual(["5000-2 Cost of Goods Sold:Food and Beverage Cost", "6150 Contracted Services", "Ask My Accountant"]);
    expect(parseImport("Full name\n6150 Contracted Services\n", "accounts").rows[0].name).toBe("6150 Contracted Services");
  });
});

describe("plain item descriptions (POR-04)", () => {
  it("says what was bought, plainly", () => {
    expect(plainLine({ description: "pack lettuce", quantity: 3, unit: "packs", plain: null })).toBe("3 packs lettuce");
    expect(plainLine({ description: "3 ea @ $15 for pack lettuce", quantity: 3, unit: "ea", plain: null })).toBe("3 packs lettuce");
    expect(plainLine({ description: "FISH SNAPPER FRESH", quantity: 2, unit: "lb", plain: null })).toBe("2 lb fish snapper fresh");
    expect(plainLine({ description: "B001546 BANKS BEER DRAUGHT 20L KEG", quantity: 4, unit: null, plain: null })).toBe("4 banks beer draught 20l keg"); // the AI's own wording does better: "4 kegs Banks beer (20 L)"
    expect(plainLine({ description: "x", quantity: 1, unit: null, plain: "3 packs lettuce" })).toBe("3 packs lettuce"); // the model's own
    expect(plainLine({ description: "Tomatoes 3 lb", quantity: 3, unit: "lb", plain: null })).toBe("Tomatoes 3 lb"); // already says it
  });
});
