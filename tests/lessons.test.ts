import { describe, expect, it } from "vitest";
import { applySupplierNames, applyWording, lessonsFrom, lessonsNote, supplierTrust, trustFlags, wasCorrected, type Lesson } from "@/lib/extract/lessons";
import { runChecks } from "@/lib/extract/checks";
import { islandProduce } from "./fixtures";

const lesson = (l: Partial<Lesson>): Lesson => ({ supplierName: "Island Produce", kind: "wording", printed: "", corrected: "", ...l });

describe("lessons from a correction (EXT-09)", () => {
  it("learns line wording, a supplier's printed name and misread numbers", () => {
    const before = { ...islandProduce(), supplier: { value: "ISL PROD", confidence: 0.6 } };
    const after = structuredClone(islandProduce());
    after.lines[0].plain = "3 lb tomatoes";
    after.total = { value: 74, confidence: 1 };
    after.lines[1].amount = 16;
    const got = lessonsFrom(before, after);
    expect(got).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "supplier_name", printed: "ISL PROD", corrected: "Island Produce" }),
        expect.objectContaining({ kind: "wording", printed: "Tomatoes 3 lb", corrected: "3 lb tomatoes" }),
        expect.objectContaining({ kind: "number", printed: "total", readValue: "47.00", corrected: "74.00" }),
        expect.objectContaining({ kind: "number", printed: "Onions 2 lb", readValue: "10.00", corrected: "16.00" }),
      ]),
    );
  });

  it("learns nothing from confirming, from spelling the same supplier, or with no supplier", () => {
    expect(lessonsFrom(islandProduce(), islandProduce())).toEqual([]);
    const ltd = { ...islandProduce(), supplier: { value: "Island Produce Ltd", confidence: 0.9 } };
    expect(lessonsFrom(ltd, islandProduce())).toEqual([]);
    const none = { ...islandProduce(), supplier: { value: null, confidence: 0 } };
    expect(lessonsFrom(islandProduce(), none)).toEqual([]);
  });
});

describe("using lessons on the next bill", () => {
  it("words a line the way the business did, ignoring case and spacing", () => {
    const e = islandProduce();
    e.lines[0].description = "TOMATOES   3 LB";
    const { extraction, applied } = applyWording(e, [lesson({ printed: "Tomatoes 3 lb", corrected: "3 lb tomatoes" })]);
    expect(extraction.lines[0].plain).toBe("3 lb tomatoes");
    expect(extraction.lines[1]).toBe(e.lines[1]);
    expect(applied).toHaveLength(1);
  });

  it("puts the business's supplier name on a name that printed oddly before", () => {
    const e = { ...islandProduce(), supplier: { value: "ISL. PROD", confidence: 0.5 } };
    const { extraction } = applySupplierNames(e, [lesson({ kind: "supplier_name", printed: "ISL PROD", corrected: "Island Produce" })]);
    expect(extraction.supplier).toEqual({ value: "Island Produce", confidence: 0.95 });
    expect(extraction.supplier_match).toMatchObject({ read: "ISL. PROD", reasons: ["corrected before"] });
    // A name the business confirmed is left alone.
    const sure = { ...e, supplier: { value: "ISL PROD", confidence: 1 } };
    expect(applySupplierNames(sure, [lesson({ kind: "supplier_name", printed: "ISL PROD", corrected: "Island Produce" })]).extraction).toBe(sure);
  });

  it("sends the latest corrections to the model as examples, up to a limit", () => {
    const note = lessonsNote([
      lesson({ printed: "EMP DEP", corrected: "empties deposit" }),
      lesson({ kind: "number", printed: "total", readValue: "41.00", corrected: "47.00" }),
    ]);
    expect(note).toContain('Island Produce: "EMP DEP" means "empties deposit"');
    expect(note).toContain("the total was read as 41.00 but was 47.00");
    expect(lessonsNote([])).toBe("");
    expect(lessonsNote(Array.from({ length: 40 }, (_, i) => lesson({ printed: `x${i}`, corrected: "y" })), 30).split("\n- ")).toHaveLength(31);
  });
});

describe("trusting a supplier", () => {
  const clean = { accepted: true, corrected: false, handwritten: false };
  it("is trusted after 5 accepted bills left as read; a correction ends the run", () => {
    expect(supplierTrust(Array(5).fill(clean), 5)).toEqual({ trusted: true, streak: 5 });
    expect(supplierTrust([clean, clean, { ...clean, corrected: true }, clean, clean, clean], 5)).toEqual({ trusted: false, streak: 2 });
    // Bills nobody has looked at yet don't count either way.
    expect(supplierTrust([{ ...clean, accepted: false }, ...Array(5).fill(clean)], 5).trusted).toBe(true);
    expect(supplierTrust([...Array(4).fill(clean), { ...clean, handwritten: true }], 5).trusted).toBe(false);
  });

  it("drops only 'hard to read' flags for fields read with fair confidence", () => {
    const e = { ...islandProduce(), total: { value: 47, confidence: 0.7 }, bill_no: { value: "45", confidence: 0.3 }, date: { value: null, confidence: 0 } };
    const flags = runChecks(e, new Date("2026-11-28T12:00:00Z"));
    const kept = trustFlags(e, flags, 0.6).map((f) => `${f.code}:${f.field}`);
    expect(kept).not.toContain("LOW_CONFIDENCE:total");
    expect(kept).toContain("LOW_CONFIDENCE:bill_no");
    expect(kept).toContain("MISSING_FIELD:date");
  });

  it("tells a correction from a confirmation", () => {
    const read = islandProduce();
    expect(wasCorrected(read, { ...read, total: { value: 47, confidence: 1 } })).toBe(false);
    expect(wasCorrected(read, { ...read, total: { value: 48, confidence: 1 } })).toBe(true);
    expect(wasCorrected(read, { ...read, supplier: { value: "Island Produce Ltd", confidence: 1 } })).toBe(false);
    expect(wasCorrected(read, null)).toBe(false);
  });
});

describe("older saved readings", () => {
  it("count a missing field as blank instead of failing", () => {
    const partial = { supplier: { value: "Island Produce", confidence: 1 } } as never;
    expect(() => wasCorrected(partial, islandProduce())).not.toThrow();
    expect(wasCorrected(partial, islandProduce())).toBe(true);
    expect(wasCorrected(islandProduce(), partial)).toBe(true);
  });
});
