import { describe, expect, it } from "vitest";
import { bookableLines, buildExport, exportFileName, taxNames, type ExportBill } from "@/lib/exports";

const tax = taxNames([]);
const bill = (p: Partial<ExportBill> = {}): ExportBill => ({
  id: "8f2c1a9e-0000-4000-8000-000000000001", supplier: "Island Produce", billNo: "45", date: "2026-11-25", sentAt: "2026-11-26T14:00:00Z", noDate: false,
  category: "Food and beverage cost", currency: "BBD", subtotal: 40, vat: 7, total: 47, paymentStatus: "unpaid", fileName: "receipt.jpg",
  lines: [
    { description: "Tomatoes 3 lb", amount: 30, taxCode: "VAT_17_5", taxAmount: 5.25 },
    { description: "Onions 2 lb", amount: 10, taxCode: "VAT_17_5", taxAmount: 1.75 },
  ],
  ...p,
});
const parse = (csv: string) => csv.replace(/^\uFEFF/, "").trim().split("\r\n").map((r) => r.split(","));

describe("QuickBooks Online bills CSV (EXP-01)", () => {
  it("has QuickBooks' columns, one row per line, each carrying the bill's details", () => {
    const [head, ...rows] = parse(buildExport("qbo", [bill()], tax).csv);
    expect(head).toEqual(["Bill No", "Supplier", "Bill Date", "Due Date", "Account", "Line Description", "Line Amount", "Line Tax Code", "Line Tax Amount", "Memo", "Currency"]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(["45", "Island Produce", "25/11/2026", "25/11/2026", "Food and beverage cost", "Tomatoes 3 lb", "30.00", "VAT 17.5%", "5.25", "Clerra: receipt.jpg", "BBD"]);
    expect(rows[1].slice(0, 3)).toEqual(["45", "Island Produce", "25/11/2026"]);
  });

  it("uses the business's own VAT code names", () => {
    const t = taxNames([{ name: "Standard 17.5%", rate: 0.175 }, { name: "Zero Rated", rate: 0 }]);
    expect(t).toMatchObject({ standard: "Standard 17.5%", zero: "Zero Rated" });
    const lines = bookableLines(bill({ lines: [{ description: "Fish", amount: 40, taxCode: "NO_VAT", taxAmount: null }], vat: 0, total: 40 }), t);
    expect(lines).toMatchObject([{ description: "Fish", amount: 40, taxCode: "Zero Rated", taxAmount: 0 }]);
  });

  it("takes VAT out of lines that include it", () => {
    const b = bill({ subtotal: 40, vat: 7, total: 47, lines: [{ description: "Tomatoes", amount: 35.25, taxCode: "VAT_17_5", taxAmount: null }, { description: "Onions", amount: 11.75, taxCode: "VAT_17_5", taxAmount: null }] });
    const lines = bookableLines(b, tax);
    expect(lines.map((l) => l.amount)).toEqual([30, 10]);
    expect(lines.map((l) => l.taxAmount)).toEqual([5.25, 1.75]);
  });

  it("books one line for a bill with no lines or lines that don't add up", () => {
    expect(bookableLines(bill({ lines: [] }), tax)).toMatchObject([{ description: "Purchases as per bill", amount: 40, taxCode: "VAT 17.5%", taxAmount: 7 }]);
    expect(bookableLines(bill({ lines: [{ description: "Tomatoes", amount: 12, taxCode: null, taxAmount: null }] }), tax)[0]).toMatchObject({ amount: 40, description: "Tomatoes" });
  });

  it("fills what QuickBooks requires when the receipt doesn't show it", () => {
    const [, row] = parse(buildExport("qbo", [bill({ date: null, noDate: true, billNo: null })], tax).csv);
    expect(row[0]).toBe("CLR-8F2C1A9E");
    expect(row[2]).toBe("26/11/2026"); // the day it was sent, in Barbados
    expect(row[9]).toContain("No date on the receipt; date sent used");
  });

  it("quotes commas and stops formulas", () => {
    const csv = buildExport("qbo", [bill({ supplier: '=HYPERLINK("x")', lines: [{ description: "Bread, sliced", amount: 40, taxCode: "VAT_17_5", taxAmount: 7 }] })], tax).csv;
    expect(csv).toContain('"Bread, sliced"');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

describe("CSV ledger and file names", () => {
  it("has every detail", () => {
    const [head, row] = parse(buildExport("ledger", [bill()], tax).csv);
    expect(head).toContain("Bill total");
    expect(row[head.indexOf("Line total")]).toBe("35.25");
    expect(row[head.indexOf("Paid")]).toBe("No");
  });
  it("names files safely", () => {
    expect(exportFileName("qbo", "Bay Street Kitchen & Bar", "November 2026")).toBe("Clerra-QuickBooks-bills-Bay-Street-Kitchen-Bar-November-2026.csv");
  });
});

describe("exact accounts and plain descriptions in the QuickBooks file (EXP-05)", () => {
  it("uses each line's own account and its plain description", () => {
    const b = bill({
      category: "5000-2 Cost of Goods Sold:Food and Beverage Cost",
      lines: [
        { description: "3 ea @ $15 for pack lettuce", plain: "3 packs lettuce", amount: 30, taxCode: "VAT_17_5", taxAmount: 5.25 },
        { description: "BLEACH 1GAL", plain: "1 gallon bleach", account: "6230-1 Repairs and Maintenance:Bar and Restaurant Supplies", amount: 10, taxCode: "VAT_17_5", taxAmount: 1.75 },
      ],
    });
    const [, a, c] = parse(buildExport("qbo", [b], tax).csv);
    expect([a[4], a[5]]).toEqual(["5000-2 Cost of Goods Sold:Food and Beverage Cost", "3 packs lettuce"]);
    expect([c[4], c[5]]).toEqual(["6230-1 Repairs and Maintenance:Bar and Restaurant Supplies", "1 gallon bleach"]);
    const [head, row] = parse(buildExport("ledger", [b], tax).csv);
    expect(row[head.indexOf("As printed")]).toBe("3 ea @ $15 for pack lettuce");
  });
});
