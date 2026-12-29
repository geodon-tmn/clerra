import { describe, expect, it } from "vitest";
import { errorText } from "@/lib/errors";

describe("errorText (NFR-05)", () => {
  it("shows the database's own reason under a failed query", () => {
    const cause = Object.assign(new Error('column "checks_version" does not exist'), { code: "42703" });
    const e = new Error("Failed query: select " + "x, ".repeat(200) + "from documents", { cause });
    const text = errorText(e);
    expect(text).toContain("caused by: column \"checks_version\" does not exist | code 42703");
    expect(text.split("\n")[0].length).toBeLessThan(310);
  });
  it("handles plain values", () => {
    expect(errorText("boom")).toBe("boom");
  });
});
