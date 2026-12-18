import { describe, expect, it } from "vitest";
import { parseImport, parseRate } from "@/lib/imports";

describe("parseImport", () => {
  it("finds the header below QuickBooks title rows", () => {
    const csv = `Bay Street Kitchen\nVendor Contact List\n\nVendor,Phone,Email\nL.A. Produce,246-555-0101,\n"Lashley & Waithe Fish Processors",,\nL.A. Produce,,\nTOTAL,,`;
    const r = parseImport(csv, "suppliers");
    expect(r.rows.map((x) => x.name)).toEqual(["L.A. Produce", "Lashley & Waithe Fish Processors"]);
    expect(r.duplicates).toBe(1);
  });

  it("reads accounts with full names and types", () => {
    const csv = `Full name,Type,Detail type\n5000-2 Cost of Goods Sold:Food and Beverage Cost,Cost of Goods Sold,Supplies\nUtilities:Electricity,Expenses,Utilities`;
    const r = parseImport(csv, "accounts");
    expect(r.rows[0]).toEqual({ name: "5000-2 Cost of Goods Sold:Food and Beverage Cost", type: "Cost of Goods Sold" });
  });

  it("reads tax codes with rates, or from the name", () => {
    expect(parseImport(`Tax code,Rate\nNo VAT (0%),0%\n17.5%,17.5%`, "taxCodes").rows).toEqual([
      { name: "No VAT (0%)", rate: 0 },
      { name: "17.5%", rate: 0.175 },
    ]);
    expect(parseImport(`Name\nVAT 17.5%`, "taxCodes").rows[0].rate).toBe(0.175);
  });

  it("accepts a plain list with no header", () => {
    expect(parseImport(`Marcadon Inc.\nR.L. Seale\nContinental Foods`, "suppliers").rows).toHaveLength(3);
  });

  it("parses rates written different ways", () => {
    expect(parseRate("17.5%")).toBe(0.175);
    expect(parseRate("0.175")).toBe(0.175);
    expect(parseRate("abc")).toBeNull();
  });
});
