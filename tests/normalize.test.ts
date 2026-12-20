import { describe, expect, it } from "vitest";
import { toIsoDate, toNumber, toTaxCode } from "@/lib/extract/normalize";
import { parseExtraction } from "@/lib/extract/parse";
import { islandProduce } from "./fixtures";

describe("reading replies the way models write them (EXT-03)", () => {
  it("reads amounts written as text", () => {
    expect(toNumber("1,234.50")).toBe(1234.5);
    expect(toNumber("$12")).toBe(12);
    expect(toNumber("BBD 47.00")).toBe(47);
    expect(toNumber("(5.00)")).toBe(-5);
    expect(toNumber("-2.50")).toBe(-2.5);
    expect(toNumber("12,50")).toBe(12.5);
    expect(toNumber("n/a")).toBeNull();
    expect(toNumber("")).toBeNull();
  });

  it("reads dates day-first, as in Barbados", () => {
    expect(toIsoDate("2026-12-18")).toBe("2026-12-18");
    expect(toIsoDate("2026-12-18T13:07:41")).toBe("2026-12-18");
    expect(toIsoDate("18/12/2026")).toBe("2026-12-18");
    expect(toIsoDate("05/12/2026")).toBe("2026-12-05");
    expect(toIsoDate("5/12/26")).toBe("2026-12-05");
    expect(toIsoDate("18-12-2026 13:07")).toBe("2026-12-18");
    expect(toIsoDate("12/18/2026")).toBe("2026-12-18"); // clearly month-first
    expect(toIsoDate("18 Dec 2026")).toBe("2026-12-18");
    expect(toIsoDate("Dec 18, 2026")).toBe("2026-12-18");
    expect(toIsoDate("31/02/2026")).toBeNull();
    expect(toIsoDate("yesterday")).toBeNull();
  });

  it("reads VAT codes written in different ways", () => {
    for (const v of ["VAT_17_5", "17.5%", "VAT 17.5", "VAT", "S"]) expect(toTaxCode(v)).toBe("VAT_17_5");
    for (const v of ["NO_VAT", "0%", "Exempt", "zero rated", "Z"]) expect(toTaxCode(v)).toBe("NO_VAT");
    expect(toTaxCode("10%")).toBe("OTHER");
    expect(toTaxCode(null)).toBeNull();
  });

  it("accepts a reply with bare values, text amounts, missing fields and other names", () => {
    const loose = {
      is_receipt: "true",
      document_type: "Sales Receipt",
      supplier: "Roaster's Restaurant & Grill",
      date: "18/12/2026",
      invoice_number: "03-915",
      currency: "$",
      payment_status: { value: "PAID", confidence: "0.9" },
      total: { value: "$126.00", confidence: 0.95 },
      items: [
        { item: "Grilled chicken", qty: "2", price: "45.00", total: "90.00", tax: "17.5%" },
        { description: "Service charge 10%", amount: "11.00" },
      ],
      notes: { tip: "none" },
    };
    const res = parseExtraction(JSON.stringify(loose));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const e = res.data;
    expect(e.document_type).toBe("other");
    expect(e.supplier).toEqual({ value: "Roaster's Restaurant & Grill", confidence: 0.7 });
    expect(e.date.value).toBe("2026-12-18");
    expect(e.bill_no.value).toBe("03-915");
    expect(e.currency.value).toBe("BBD");
    expect(e.payment_status).toEqual({ value: "paid", confidence: 0.9 });
    expect(e.total).toEqual({ value: 126, confidence: 0.95 });
    expect(e.subtotal).toEqual({ value: null, confidence: 0 });
    expect(e.vat.value).toBeNull();
    expect(e.lines).toHaveLength(2);
    expect(e.lines[0]).toMatchObject({ description: "Grilled chicken", quantity: 2, unit_price: 45, amount: 90, tax_code: "VAT_17_5" });
    expect(e.lines[1]).toMatchObject({ description: "Service charge 10%", amount: 11, tax_code: null });
    expect(e.notes).toBe('{"tip":"none"}');
  });

  it("reads a reply wrapped in another object or a code fence", () => {
    expect(parseExtraction("```json\n" + JSON.stringify({ extraction: islandProduce() }) + "\n```").ok).toBe(true);
  });
});
