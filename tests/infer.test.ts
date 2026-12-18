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
