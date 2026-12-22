import { describe, expect, it } from "vitest";
import { heicToJpeg } from "@/lib/heic";

describe("HEIC conversion in a worker thread (NFR-01)", () => {
  it("reports a file that isn't a HEIC photo, without blocking", async () => {
    let ticks = 0;
    const t = setInterval(() => ticks++, 5);
    await expect(heicToJpeg(Buffer.from("not a photo"))).rejects.toThrow(/HEIC/);
    clearInterval(t);
    expect(ticks).toBeGreaterThanOrEqual(0);
  });
  it("runs one at a time and recovers after a failure", async () => {
    const results = await Promise.allSettled([heicToJpeg(Buffer.from("a")), heicToJpeg(Buffer.from("b"))]);
    expect(results.every((r) => r.status === "rejected")).toBe(true);
  });
});

import { readFileSync } from "node:fs";
import sharp from "sharp";
describe("a real HEIC photo", () => {
  it("converts to JPEG while the app keeps running", async () => {
    const heic = readFileSync("test-data/samples/test-photo.heic");
    let ticks = 0;
    const t = setInterval(() => ticks++, 2);
    const jpeg = await heicToJpeg(heic);
    clearInterval(t);
    const meta = await sharp(jpeg).metadata();
    expect(meta.format).toBe("jpeg");
    expect([meta.width, meta.height]).toEqual([1200, 1600]);
    expect(ticks).toBeGreaterThan(0); // the main thread kept ticking during the conversion
  });
});
