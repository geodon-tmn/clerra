import { describe, expect, it } from "vitest";
import { guessFromHistory, matchByName, nameSimilarity, normName, recogniseSupplier, type SupplierHistory } from "@/lib/extract/suppliers";
import { runChecks } from "@/lib/extract/checks";
import type { Extraction } from "@/lib/extract/schema";

const f = <T,>(value: T | null, confidence = 0.95) => ({ value, confidence });
const reading = (p: Partial<Extraction> = {}): Extraction => ({
  is_receipt: true, document_type: "bill", handwritten: false,
  supplier: f("Island Produce"), date: f("2026-12-01"), bill_no: f("IP-20231"), currency: f("BBD"),
  payment_status: f(null, 0), payment_method: f(null, 0), subtotal: f(40), vat: f(7), total: f(47), suggested_category: f("Food and beverage cost"),
  lines: [
    { description: "Tomatoes 3 lb", quantity: 3, unit: "lb", unit_price: 10, amount: 30, tax_code: "VAT_17_5", tax_amount: 5.25, confidence: 0.95 },
    { description: "Onions 2 lb", quantity: 2, unit: "lb", unit_price: 5, amount: 10, tax_code: "VAT_17_5", tax_amount: 1.75, confidence: 0.95 },
  ],
  notes: null,
  ...p,
});
const history: SupplierHistory[] = [
  { supplier: "Island Produce Ltd", readAs: ["ISL. PRODUCE"], phone: "(246) 428-1234", vatNumber: null, billNo: "IP-19877", items: ["Tomatoes 5 lb", "Onions 4 lb", "Sweet peppers"] },
  { supplier: "Banks Breweries", readAs: [], phone: "246 227 6700", vatNumber: "1000123456", billNo: "000845", items: ["Banks Beer 24 pack", "Deputy 12 pack"] },
  { supplier: "Goddard Catering Group", readAs: [], phone: null, vatNumber: null, billNo: "GCG/5512", items: ["Napkins", "Foil trays"] },
];

describe("supplier names (EXT-07)", () => {
  it("ignores case, punctuation and words like Ltd", () => {
    expect(normName("ISLAND PRODUCE LTD.")).toBe("island produce");
    expect(nameSimilarity("Island Produce Ltd", "ISLAND PRODUCE")).toBe(1);
    expect(nameSimilarity("Isl Produce", "Island Produce")).toBeGreaterThan(0.88);
    expect(nameSimilarity("lsland Prodmce", "Island Produce")).toBeGreaterThan(0.8); // misread letters
    expect(nameSimilarity("Banks Breweries", "Island Produce")).toBeLessThan(0.5);
  });

  it("uses the business's name for a supplier it already knows", () => {
    const r = recogniseSupplier(reading({ supplier: f("ISLAND PRODUCE LIMITED", 0.9) }), ["Island Produce Ltd"], []);
    expect(r.supplier).toEqual({ value: "Island Produce Ltd", confidence: 0.9 });
    expect(r.supplier_match).toMatchObject({ read: "ISLAND PRODUCE LIMITED", how: "name" });
    expect(runChecks(r).some((x) => x.field === "supplier")).toBe(false); // nothing to check
  });

  it("learns names the business corrected before", () => {
    expect(matchByName("ISL. PRODUCE", [], history)).toMatchObject({ name: "Island Produce Ltd", score: 1, via: "a name you corrected before" });
  });

  it("suggests a likely match, to be confirmed", () => {
    const r = recogniseSupplier(reading({ supplier: f("Goddards Catering", 0.9) }), [], history);
    expect(r.supplier.value).toBe("Goddard Catering Group");
    expect(r.supplier.confidence).toBe(0.6);
    expect(runChecks(r).find((x) => x.field === "supplier")?.code).toBe("SUPPLIER_GUESS");
  });

  it("keeps a clear new supplier as it is", () => {
    const e = reading({ supplier: f("Massy Stores", 0.97) });
    expect(recogniseSupplier(e, ["Island Produce Ltd"], history)).toBe(e);
  });

  it("never changes a name the business confirmed", () => {
    const e = reading({ supplier: f("Isl Produce", 1) });
    expect(recogniseSupplier(e, ["Island Produce Ltd"], history)).toBe(e);
  });
});

describe("recognising suppliers from earlier receipts (EXT-07)", () => {
  it("knows the supplier from the phone or VAT number when the name can't be read", () => {
    const byPhone = recogniseSupplier(reading({ supplier: f(null, 0), supplier_details: { phone: "428 1234", vat_number: null, address: null } }), [], history);
    expect(byPhone.supplier.value).toBe("Island Produce Ltd");
    expect(byPhone.supplier_match?.reasons).toContain("same phone number");
    const byVat = recogniseSupplier(reading({ supplier: f("B@^ks", 0.3), lines: [], bill_no: f(null, 0), supplier_details: { phone: null, vat_number: "1000-123-456", address: null } }), [], history);
    expect(byVat.supplier.value).toBe("Banks Breweries");
    expect(byVat.supplier.confidence).toBe(0.6); // still to confirm
  });

  it("uses the bill number style and the items bought", () => {
    const g = guessFromHistory(reading({ supplier: f(null, 0) }), history);
    expect(g?.name).toBe("Island Produce Ltd");
    expect(g?.reasons).toEqual(expect.arrayContaining(["same bill number style", "same items as earlier bills"]));
    const r = recogniseSupplier(reading({ supplier: f(null, 0) }), [], history);
    expect(r.supplier).toEqual({ value: "Island Produce Ltd", confidence: 0.6 });
    expect(r.supplier_match?.read).toBeNull();
  });

  it("doesn't guess without real evidence", () => {
    const e = reading({ supplier: f(null, 0), bill_no: f("77", 0.9), lines: [{ ...reading().lines[0], description: "Diesel 40 L" }] });
    expect(recogniseSupplier(e, [], history)).toBe(e);
  });
});
