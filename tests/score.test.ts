import { describe, expect, it } from "vitest";
import { sameSupplier, scoreDoc } from "@/lib/score";
import { islandProduce, islandProduceAnswer } from "./fixtures";

describe("scoreDoc", () => {
  it("scores a perfect read as all right", () => {
    const s = scoreDoc(islandProduce(), islandProduceAnswer());
    expect(s.core).toBe(true);
    expect(Object.values(s.fields).every((v) => v === true)).toBe(true);
  });

  it("marks a wrong total and fails the core check", () => {
    const e = islandProduce();
    e.total.value = 74;
    const s = scoreDoc(e, islandProduceAnswer());
    expect(s.fields.total).toBe(false);
    expect(s.core).toBe(false);
  });

  it("matches lines regardless of order", () => {
    const e = islandProduce();
    e.lines.reverse();
    expect(scoreDoc(e, islandProduceAnswer()).fields.line_amounts).toBe(true);
  });

  it("catches a wrong VAT code on a line", () => {
    const e = islandProduce();
    e.lines[0].tax_code = "NO_VAT";
    expect(scoreDoc(e, islandProduceAnswer()).fields.line_tax_codes).toBe(false);
  });

  it("scores a failed extraction as wrong", () => {
    const s = scoreDoc(null, islandProduceAnswer());
    expect(s.core).toBe(false);
    expect(s.fields.supplier).toBe(false);
  });

  it("treats a short supplier name as matching the full one", () => {
    expect(sameSupplier("Lashley & Waithe", "Lashley & Waithe Fish Processors")).toBe(true);
    expect(sameSupplier("Marcadon Inc.", "Marcadon")).toBe(true);
    expect(sameSupplier("R.L. Seale", "Continental Foods")).toBe(false);
  });
});
