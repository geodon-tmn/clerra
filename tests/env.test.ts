import { afterEach, describe, expect, it } from "vitest";
import { cleanSecret, describeKey } from "@/lib/extract/providers/env";

afterEach(() => { delete process.env.TEST_KEY; });

describe("cleanSecret", () => {
  it("removes spaces, quotes and a pasted NAME= prefix", () => {
    for (const v of ["  abc123\n", '"abc123"', "TEST_KEY=abc123", "TEST_KEY='abc123'"]) {
      process.env.TEST_KEY = v;
      expect(cleanSecret("TEST_KEY")).toBe("abc123");
    }
  });
  it("treats empty as missing", () => {
    process.env.TEST_KEY = "  ";
    expect(cleanSecret("TEST_KEY")).toBeUndefined();
  });
});

describe("describeKey", () => {
  it("describes a key without revealing it", () => {
    const d = describeKey("sk-ant-secretvalue", "sk-ant-");
    expect(d).toContain('starts with "sk-ant-"');
    expect(d).not.toContain("secretvalue");
  });
});
