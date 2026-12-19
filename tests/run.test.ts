import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { runExtraction } from "@/lib/extract/run";
import { prepareFile } from "@/lib/extract/prepare";
import type { Provider, PreparedFile } from "@/lib/extract/providers/types";
import { islandProduce } from "./fixtures";

const file: PreparedFile = { name: "x.jpg", mimeType: "image/jpeg", base64: "" };

function fakeProvider(replies: string[]): Provider & { calls: number } {
  const p = {
    id: "fake",
    model: "fake-1",
    price: { input: 1, output: 2 },
    calls: 0,
    async call() {
      const text = replies[Math.min(p.calls, replies.length - 1)];
      p.calls++;
      return { text, inputTokens: 1000, outputTokens: 500 };
    },
  };
  return p;
}

describe("runExtraction (EXT-03, EXT-05, NFR-11)", () => {
  it("returns the extraction, prompt version, raw text and cost", async () => {
    const p = fakeProvider([JSON.stringify(islandProduce())]);
    const r = await runExtraction(p, file);
    expect(r.extraction?.supplier.value).toBe("Island Produce");
    expect(r.attempts).toBe(1);
    expect(r.raw).toHaveLength(1);
    expect(r.promptVersion).toBeTruthy();
    expect(r.costUsd).toBeCloseTo(0.002);
  });

  it("retries once after invalid output, then succeeds", async () => {
    const p = fakeProvider(["not json", JSON.stringify(islandProduce())]);
    const r = await runExtraction(p, file);
    expect(p.calls).toBe(2);
    expect(r.extraction).not.toBeNull();
    expect(r.attempts).toBe(2);
  });

  it("gives up with an error after a second invalid answer", async () => {
    const p = fakeProvider(["not json", "still not json"]);
    const r = await runExtraction(p, file);
    expect(p.calls).toBe(2);
    expect(r.extraction).toBeNull();
    expect(r.error).toBeTruthy();
  });

  it("reports an API failure without throwing", async () => {
    const p: Provider = { id: "down", model: "x", async call() { throw new Error("timeout"); } };
    const r = await runExtraction(p, file);
    expect(r.error).toContain("timeout");
  });
});

describe("prepareFile (CAP-01)", () => {
  it("converts an image to JPEG within the size limit", async () => {
    const bytes = readFileSync("test-data/samples/island-produce.png");
    const out = await prepareFile("island-produce.png", bytes);
    expect(out.mimeType).toBe("image/jpeg");
    expect("base64" in out && out.base64.length).toBeGreaterThan(1000);
  });

  it("passes PDFs through and rejects unknown types", async () => {
    const pdf = await prepareFile("bill.pdf", Buffer.from("%PDF-1.4"));
    expect(pdf.mimeType).toBe("application/pdf");
    await expect(prepareFile("bill.docx", Buffer.from("x"))).rejects.toThrow();
  });
});
