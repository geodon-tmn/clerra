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
    old.date.value = "2025-06-01"; // more than a year before
    expect(codes(old)).toContain("OLD_DATE");
  });
});

describe("date tolerance (VAL-04, VAL-05)", () => {
  const sent = new Date("2026-12-21T15:00:00Z");
  const withDate = (value: string, confidence: number, handwritten = false) => ({ ...islandProduce(), handwritten, date: { value, confidence } });
  const dateFlags = (e: ReturnType<typeof withDate>) => runChecks(e, sent).filter((f) => f.field === "date").map((f) => f.code);
  it("accepts a plausible date the model was modest about", () => {
    expect(dateFlags(withDate("2026-12-18", 0.7))).toEqual([]);
    expect(dateFlags(withDate("2026-11-02", 0.55))).toEqual([]);
  });
  it("still flags unlikely or very unsure dates", () => {
    expect(dateFlags(withDate("2026-12-18", 0.4))).toEqual(["LOW_CONFIDENCE"]); // too unsure
    expect(dateFlags(withDate("2026-08-01", 0.7))).toEqual(["LOW_CONFIDENCE"]); // unsure and months back
    expect(dateFlags(withDate("2026-12-18", 0.7, true))).toEqual(["LOW_CONFIDENCE"]); // handwritten
    expect(dateFlags(withDate("2027-01-30", 0.95))).toEqual(["FUTURE_DATE"]);
    expect(dateFlags(withDate("2025-11-30", 0.95))).toEqual(["OLD_DATE"]); // likely a misread year
  });
  it("doesn't flag an older receipt read clearly", () => {
    expect(dateFlags(withDate("2026-07-15", 0.95))).toEqual([]);
  });
});
