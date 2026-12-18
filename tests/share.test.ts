import { describe, expect, it } from "vitest";
import { buildShareReport } from "@/lib/share";
import { islandProduce, islandProduceAnswer } from "./fixtures";

const row = (extraction = islandProduce()) => ({
  key: "abcdef1234567890", provider: "anthropic", model: "m1", promptVersion: "v2",
  extraction, flags: [], error: null, answer: islandProduceAnswer(),
});

describe("buildShareReport", () => {
  it("says so when nothing was missed", () => {
    const r = buildShareReport([row()], "t");
    expect(r).toContain("1 of 1");
    expect(r).toContain("No misses");
  });

  it("lists wrong fields with read and correct values, by short ID only", () => {
    const e = islandProduce();
    e.total.value = 74;
    e.lines[0].tax_code = "NO_VAT";
    const r = buildShareReport([row(e)], "t");
    expect(r).toContain("doc-abcdef");
    expect(r).not.toContain("abcdef1234567890");
    expect(r).toContain("Total: read 74.00, correct 47.00");
    expect(r).toContain("VAT code read NO_VAT, correct VAT_17_5");
  });

  it("reports missed and extra lines", () => {
    const e = islandProduce();
    e.lines = [e.lines[0], { ...e.lines[1], description: "Onion", amount: 11 }];
    const r = buildShareReport([row(e)], "t");
    expect(r).toContain('missed line "Onions 2 lb" 10.00');
    expect(r).toContain('extra line read: "Onion" 11.00');
  });
});
