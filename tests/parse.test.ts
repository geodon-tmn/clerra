import { describe, expect, it } from "vitest";
import { extractJsonText, parseExtraction } from "@/lib/extract/parse";
import { islandProduce } from "./fixtures";

describe("parseExtraction (EXT-01, EXT-03)", () => {
  it("accepts a valid JSON answer", () => {
    const res = parseExtraction(JSON.stringify(islandProduce()));
    expect(res.ok).toBe(true);
  });

  it("finds JSON inside code fences and commentary", () => {
    const text = "Here you go:\n```json\n" + JSON.stringify(islandProduce()) + "\n```";
    expect(parseExtraction(text).ok).toBe(true);
    expect(extractJsonText("no json here")).toBeNull();
  });

  it("reads a day-first date, and treats a date it can't understand as not found", () => {
    const dmy = parseExtraction(JSON.stringify({ ...islandProduce(), date: { value: "25/11/2026", confidence: 0.9 } }));
    expect(dmy.ok && dmy.data.date).toEqual({ value: "2026-11-25", confidence: 0.9 });
    const junk = parseExtraction(JSON.stringify({ ...islandProduce(), date: { value: "sometime last week", confidence: 0.9 } }));
    expect(junk.ok && junk.data.date).toEqual({ value: null, confidence: 0 });
  });

  it("keeps confidences between 0 and 1, reading percentages", () => {
    const pct = parseExtraction(JSON.stringify({ ...islandProduce(), total: { value: 47, confidence: 95 } }));
    expect(pct.ok && pct.data.total.confidence).toBe(0.95);
    const odd = parseExtraction(JSON.stringify({ ...islandProduce(), total: { value: 47, confidence: -3 } }));
    expect(odd.ok && odd.data.total.confidence).toBe(0);
  });

  it("still refuses a reply that isn't a reading at all", () => {
    expect(parseExtraction("Sorry, I can't read this image.").ok).toBe(false);
    expect(parseExtraction('{"supplier": ').ok).toBe(false);
  });

  it("rounds amounts to 2 decimals", () => {
    const e = islandProduce();
    e.total.value = 47.004;
    const res = parseExtraction(JSON.stringify(e));
    expect(res.ok && res.data.total.value).toBe(47);
  });
});
