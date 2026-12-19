import { describe, expect, it } from "vitest";
import { inferVat } from "@/lib/extract/infer";
import { runExtraction } from "@/lib/extract/run";
import type { Provider } from "@/lib/extract/providers/types";
import { islandProduce } from "./fixtures";

/** Island Produce with VAT charged at 17.5% on top, but no VAT amounts printed. */
const noVatPrinted = () => {
  const e = islandProduce();
  e.vat = { value: null, confidence: 0.3 };
  e.lines = e.lines.map((l) => ({ ...l, tax_amount: null }));
  return e;
};

describe("inferVat (LIN-02)", () => {
  it("works out VAT added on top at 17.5%", () => {
    const { extraction, inferred } = inferVat(noVatPrinted());
    expect(extraction.vat.value).toBe(7);
    expect(extraction.lines.map((l) => l.tax_amount)).toEqual([5.25, 1.75]);
    expect(extraction.vat.confidence).toBeLessThan(0.85);
    expect(inferred.map((i) => i.field)).toEqual(["lines.0", "lines.1", "vat"]);
  });

  it("works out VAT included in the price when the lines already add up to the total", () => {
    const e = noVatPrinted();
    e.subtotal = { value: null, confidence: 0.3 };
    e.lines = [{ ...e.lines[0], amount: 47 }];
    const { extraction } = inferVat(e);
    expect(extraction.vat.value).toBe(7); // 47 × 0.175 ÷ 1.175
  });

  it("leaves zero-rated lines alone", () => {
    const e = noVatPrinted();
    e.lines = e.lines.map((l) => ({ ...l, tax_code: "NO_VAT" as const }));
    e.subtotal = { value: 40, confidence: 0.9 };
    e.total = { value: 40, confidence: 0.9 };
    const { extraction, inferred } = inferVat(e);
    expect(extraction.vat.value).toBeNull();
    expect(inferred).toEqual([]);
  });

  it("uses total minus subtotal when no lines are coded", () => {
    const e = noVatPrinted();
    e.lines = e.lines.map((l) => ({ ...l, tax_code: null }));
    const { extraction } = inferVat(e);
    expect(extraction.vat.value).toBe(7);
  });

  it("doesn't touch VAT that is printed", () => {
    const { extraction, inferred } = inferVat(islandProduce());
    expect(extraction).toEqual(islandProduce());
    expect(inferred).toEqual([]);
  });

  it("follows the rate in settings", () => {
    const { extraction } = inferVat(noVatPrinted(), 0.15);
    expect(extraction.vat.value).toBe(6);
  });
});

describe("runExtraction with inferred VAT", () => {
  it("flags worked-out VAT for review without a duplicate low-confidence flag", async () => {
    const p: Provider = { id: "fake", model: "f", async call() { return { text: JSON.stringify(noVatPrinted()), inputTokens: 1, outputTokens: 1 }; } };
    const r = await runExtraction(p, { name: "x.jpg", mimeType: "image/jpeg", base64: "" });
    expect(r.extraction?.vat.value).toBe(7);
    expect(r.flags.some((f) => f.code === "VAT_INFERRED" && f.field === "vat")).toBe(true);
    expect(r.flags.some((f) => f.code === "LOW_CONFIDENCE" && f.field === "vat")).toBe(false);
    expect(r.raw[0]).toContain('"vat":{"value":null'); // original model answer kept (AUD-02)
  });
});


describe("VAT-inclusive and total-only receipts (LIN-02)", () => {
  it("treats a subtotal printed as the full price as VAT-inclusive", async () => {
    const { inferVat } = await import("@/lib/extract/infer");
    const { runChecks } = await import("@/lib/extract/checks");
    const e = { ...islandProduce(), subtotal: { value: 63.99, confidence: 0.95 }, vat: { value: 9.53, confidence: 0.95 }, total: { value: 63.99, confidence: 0.95 },
      lines: [{ description: "Groceries", quantity: 1, unit: null, unit_price: 63.99, amount: 63.99, tax_code: "VAT_17_5" as const, tax_amount: 9.53, confidence: 0.95 }] };
    const { extraction, inferred } = inferVat(e, 0.175);
    expect(extraction.subtotal.value).toBe(54.46);
    expect(inferred.map((i) => i.field)).toEqual(["subtotal"]);
    expect(runChecks(extraction, new Date("2026-11-28")).map((f) => f.code)).not.toEqual(expect.arrayContaining(["TOTAL_MISMATCH", "VAT_RATE"]));
  });

  it("works out VAT included in the total when only a total is printed", async () => {
    const { inferVat } = await import("@/lib/extract/infer");
    const e = { ...islandProduce(), subtotal: { value: null, confidence: 0 }, vat: { value: null, confidence: 0 }, total: { value: 126, confidence: 0.95 },
      lines: [{ description: "Meal", quantity: 1, unit: null, unit_price: 126, amount: 126, tax_code: null, tax_amount: null, confidence: 0.95 }] };
    const { extraction, inferred } = inferVat(e, 0.175);
    expect(extraction.vat.value).toBe(18.77);
    expect(extraction.subtotal.value).toBe(107.23);
    expect(inferred.map((i) => i.field)).toEqual(["vat", "subtotal"]);
  });

  it("doesn't add VAT to a document whose lines are all VAT-free", async () => {
    const { inferVat } = await import("@/lib/extract/infer");
    const e = { ...islandProduce(), subtotal: { value: null, confidence: 0 }, vat: { value: null, confidence: 0 }, total: { value: 20, confidence: 0.95 },
      lines: [{ description: "Bread", quantity: 1, unit: null, unit_price: 20, amount: 20, tax_code: "NO_VAT" as const, tax_amount: null, confidence: 0.95 }] };
    expect(inferVat(e, 0.175).extraction.vat.value).toBeNull();
  });
});
