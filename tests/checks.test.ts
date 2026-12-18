import { describe, expect, it } from "vitest";
import { runChecks } from "@/lib/extract/checks";
import { islandProduce } from "./fixtures";

const today = new Date("2026-12-01T12:00:00Z");
const codes = (e: ReturnType<typeof islandProduce>) => runChecks(e, today).map((f) => f.code);

describe("runChecks", () => {
  it("raises nothing on a clean, consistent bill", () => {
    expect(codes(islandProduce())).toEqual([]);
  });

  it("flags subtotal + VAT not equal to total (VAL-02)", () => {
    const e = islandProduce();
    e.total.value = 50;
    expect(codes(e)).toContain("TOTAL_MISMATCH");
  });

  it("flags lines that don't add up (LIN-03)", () => {
    const e = islandProduce();
    e.lines = e.lines.slice(0, 1);
    expect(codes(e)).toContain("LINES_MISMATCH");
  });

  it("accepts lines that already include VAT", () => {
    const e = islandProduce();
    e.lines = [{ ...e.lines[0], amount: 47, tax_amount: 7 }];
    expect(codes(e)).not.toContain("LINES_MISMATCH");
  });

  it("flags VAT that isn't 17.5% of standard-rated lines (VAL-03)", () => {
    const e = islandProduce();
    e.vat.value = 9;
    e.total.value = 49;
    expect(codes(e)).toContain("VAT_RATE");
  });

  it("doesn't apply the VAT rate check to zero-rated bills", () => {
    const e = islandProduce();
    e.lines = e.lines.map((l) => ({ ...l, tax_code: "NO_VAT" as const, tax_amount: 0 }));
    e.vat.value = 0;
    e.subtotal.value = 40;
    e.total.value = 40;
    expect(codes(e)).toEqual([]);
  });

  it("flags low confidence and missing required fields (VAL-04)", () => {
    const e = islandProduce();
    e.total.confidence = 0.6;
    e.supplier.value = null;
    const c = codes(e);
    expect(c).toContain("LOW_CONFIDENCE");
    expect(c).toContain("MISSING_FIELD");
  });

  it("flags handwritten bills (LIN-06)", () => {
    const e = islandProduce();
    e.handwritten = true;
    expect(codes(e)).toContain("HANDWRITTEN");
  });

  it("flags future and old dates (VAL-05)", () => {
    const future = islandProduce();
    future.date.value = "2027-01-15";
    expect(codes(future)).toContain("FUTURE_DATE");
    const old = islandProduce();
    old.date.value = "2026-06-01";
    expect(codes(old)).toContain("OLD_DATE");
  });
});
