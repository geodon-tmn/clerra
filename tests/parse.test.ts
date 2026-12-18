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

  it("rejects a malformed date with a readable error", () => {
    const bad = { ...islandProduce(), date: { value: "25/11/2026", confidence: 0.9 } };
    const res = parseExtraction(JSON.stringify(bad));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("date");
  });

  it("rejects confidences outside 0 to 1", () => {
    const bad = { ...islandProduce(), total: { value: 47, confidence: 3 } };
    expect(parseExtraction(JSON.stringify(bad)).ok).toBe(false);
  });

  it("rounds amounts to 2 decimals", () => {
    const e = islandProduce();
    e.total.value = 47.004;
    const res = parseExtraction(JSON.stringify(e));
    expect(res.ok && res.data.total.value).toBe(47);
  });
});
