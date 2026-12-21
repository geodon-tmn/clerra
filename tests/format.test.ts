import { describe, expect, it } from "vitest";
import { billDate, rowReasons, shortDay, vatCodeLabel, type EntryRow } from "@/components/app/format";
import { monthOptions, pickMonth } from "@/lib/months";

const row = (p: Partial<EntryRow>) => ({ date: null, noDate: false, status: { label: "Ready", tone: "ok", reasons: [] }, ...p }) as unknown as EntryRow;

describe("table formatting (POR-04, POR-05)", () => {
  it("shows No date when the business said there isn't one", () => {
    expect(billDate(row({ date: "25/11/2026" }))).toBe("25/11/2026");
    expect(billDate(row({ noDate: true }))).toBe("No date");
    expect(billDate(row({}))).toBeNull();
  });
  it("writes short dates and VAT codes", () => {
    expect(shortDay("05/11/2026")).toBe("5 Nov");
    expect(shortDay(null)).toBeNull();
    expect(vatCodeLabel("VAT_17_5")).toBe("17.5%");
    expect(vatCodeLabel("NO_VAT")).toBe("No VAT");
  });
  it("lists up to two reasons in the row, then a count", () => {
    const s = (reasons: string[]) => row({ status: { label: "Needs attention", tone: "error", reasons } });
    expect(rowReasons(row({}))).toBeNull();
    expect(rowReasons(s(["A", "B"]))).toBe("A · B");
    expect(rowReasons(s(["A", "B", "C"]))).toBe("3 things need attention");
  });
});

describe("months", () => {
  it("offers the last 12 months plus months with entries, newest first", () => {
    const m = monthOptions(["2025-01", "bad"], new Date("2026-11-20T12:00:00Z"));
    expect(m[0]).toBe("2026-11");
    expect(m).toContain("2025-12");
    expect(m.at(-1)).toBe("2025-01");
    expect(m).not.toContain("bad");
  });
  it("falls back to this month for a bad value", () => {
    expect(pickMonth("2026-03")).toBe("2026-03");
    expect(pickMonth("all", true)).toBe("all");
    expect(pickMonth("all")).toMatch(/^\d{4}-\d{2}$/);
  });
});

import { inPeriod, periodLabel, periodQuery, pickPeriod, yearOptions } from "@/lib/months";
describe("periods: month, year or all", () => {
  const now = new Date("2026-12-21T16:00:00Z");
  it("defaults to this month, or everything", () => {
    expect(pickPeriod({}, "month", now)).toEqual({ year: 2026, month: 12 });
    expect(pickPeriod({}, "all", now)).toEqual({ year: "all", month: "all" });
  });
  it("reads month and year separately, and older links", () => {
    expect(pickPeriod({ year: "2025", month: "3" }, "month", now)).toEqual({ year: 2025, month: 3 });
    expect(pickPeriod({ year: "2025" }, "month", now)).toEqual({ year: 2025, month: "all" });
    expect(pickPeriod({ year: "2025", month: "all" }, "month", now)).toEqual({ year: 2025, month: "all" });
    expect(pickPeriod({ year: "all", month: "4" }, "month", now)).toEqual({ year: "all", month: "all" });
    expect(pickPeriod({ month: "2024-07" }, "month", now)).toEqual({ year: 2024, month: 7 });
    expect(pickPeriod({ month: "all" }, "month", now)).toEqual({ year: "all", month: "all" });
    expect(pickPeriod({ year: "20x5", month: "13" }, "month", now)).toEqual({ year: 2026, month: 12 });
  });
  it("filters, labels and links periods", () => {
    expect(inPeriod("2025-03", { year: 2025, month: 3 })).toBe(true);
    expect(inPeriod("2025-04", { year: 2025, month: 3 })).toBe(false);
    expect(inPeriod("2025-11", { year: 2025, month: "all" })).toBe(true);
    expect(inPeriod("2024-11", { year: 2025, month: "all" })).toBe(false);
    expect(inPeriod("2019-01", { year: "all", month: "all" })).toBe(true);
    expect(periodLabel({ year: 2025, month: 3 })).toBe("March 2025");
    expect(periodLabel({ year: 2025, month: "all" })).toBe("2025");
    expect(periodQuery({ year: "all", month: "all" })).toBe("year=all");
    expect(yearOptions(["2023-05"], now)).toEqual([2026, 2025, 2023]);
  });
});
