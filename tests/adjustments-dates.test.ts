import { describe, expect, it } from "vitest";
import { finishExtraction } from "@/lib/extract/run";
import { parseExtraction } from "@/lib/extract/parse";
import { bookableLines, taxNames } from "@/lib/exports";
import { applyDateOrder, learnOrder, readings } from "@/lib/extract/date-order";
import type { Extraction } from "@/lib/extract/schema";

const f = <T,>(value: T | null, confidence = 0.95) => ({ value, confidence });
/** The Banks Distribution tax invoice: 4 kegs at 134.54, VAT 94.18, empties deposit 0.04, total 632.38. */
const banks = (p: Partial<Extraction> = {}): Extraction => ({
  is_receipt: true, document_type: "invoice", handwritten: false,
  supplier: f("Banks Distribution"), date: f("2026-12-05"), bill_no: f("0054076646 - 014"), currency: f("BBD"),
  payment_status: f<"paid" | "unpaid">("unpaid"), payment_method: f(null, 0), subtotal: f(538.16), vat: f(94.18), total: f(632.38),
  suggested_category: f("Liquor"),
  lines: [{ description: "B001546 BANKS BEER DRAUGHT 20L KEG, qty 4 at 134.54 (empties deposit 0.04)", quantity: 4, unit: null, unit_price: 134.54, amount: 538.16, tax_code: "VAT_17_5", tax_amount: null, confidence: 0.95 }],
  notes: null,
  ...p,
});
const today = new Date("2026-12-21T12:00:00Z");

describe("other charges after VAT (LIN-07)", () => {
  it("reconciles the Banks invoice: the empties deposit makes up the difference", () => {
    const { extraction, flags } = finishExtraction(banks(), today);
    expect(extraction.adjustments).toEqual([{ description: "Empties deposit", amount: 0.04, kind: "deposit" }]);
    expect(flags.filter((x) => x.code === "TOTAL_MISMATCH" || x.code === "LINES_MISMATCH")).toEqual([]);
  });

  it("uses other charges the model reads separately", () => {
    const reply = { ...banks(), lines: [{ ...banks().lines[0], description: "B001546 BANKS BEER DRAUGHT 20L KEG" }], adjustments: undefined, empties_deposit: "0.04" };
    const parsed = parseExtraction(JSON.stringify(reply));
    expect(parsed.ok && parsed.data.adjustments).toEqual([{ description: "Empties deposit", amount: 0.04, kind: "deposit" }]);
    const listed = parseExtraction(JSON.stringify({ ...banks(), adjustments: [{ description: "Discount", amount: -5, kind: "discount" }], total: f(627.34) }));
    expect(listed.ok && finishExtraction(listed.data, today).flags.filter((x) => x.code === "TOTAL_MISMATCH")).toEqual([]);
  });

  it("still flags a gap nothing explains", () => {
    const { extraction, flags } = finishExtraction(banks({ lines: [{ ...banks().lines[0], description: "Keg" }] }), today);
    expect(extraction.adjustments).toBeUndefined();
    expect(flags.map((x) => x.code)).toContain("TOTAL_MISMATCH");
  });

  it("works out VAT on the goods, not the deposit", () => {
    const { extraction } = finishExtraction(banks({ subtotal: f(null, 0), vat: f(null, 0), lines: [], adjustments: [{ description: "Empties deposit", amount: 0.04, kind: "deposit" }] }), today);
    expect(extraction.vat.value).toBe(94.18); // 632.34 × 17.5 ÷ 117.5
    expect(extraction.subtotal.value).toBe(538.16);
  });

  it("exports the deposit as its own line, so the bill adds up to the total in QuickBooks", () => {
    const lines = bookableLines(
      { id: "x", supplier: "Banks Distribution", billNo: "1", date: "2026-12-05", sentAt: "2026-12-05T18:00:00Z", noDate: false, category: "Liquor", currency: "BBD",
        subtotal: 538.16, vat: 94.18, total: 632.38, paymentStatus: "unpaid", fileName: "banks.jpg",
        lines: [{ description: "Keg", amount: 538.16, taxCode: "VAT_17_5", taxAmount: 94.18 }], adjustments: [{ description: "Empties deposit", amount: 0.04 }] },
      taxNames([]),
    );
    expect(lines).toMatchObject([
      { description: "Keg", amount: 538.16, taxCode: "VAT 17.5%", taxAmount: 94.18 },
      { description: "Empties deposit", amount: 0.04, taxCode: "Zero-rated", taxAmount: 0 },
    ]);
    expect(Math.round(lines.reduce((t, l) => t + l.amount + l.taxAmount, 0) * 100) / 100).toBe(632.38);
  });
});

describe("day/month order per supplier (EXT-08)", () => {
  it("reads printed dates both ways", () => {
    expect(readings("05/12/2026 14:48:27")).toEqual({ DMY: "2026-12-05", MDY: "2026-05-12", ambiguous: true });
    expect(readings("25/11/26")).toMatchObject({ DMY: "2026-11-25", MDY: null, ambiguous: false });
  });

  it("learns from unambiguous dates and from corrections", () => {
    expect(learnOrder([{ printed: "11/25/2026", iso: "2026-11-25", confirmed: false }])).toEqual({ order: "MDY", seen: 1 });
    expect(learnOrder([{ printed: "12/05/2026", iso: "2026-12-05", confirmed: true }])).toEqual({ order: "MDY", seen: 1 }); // corrected to 5 Dec
    expect(learnOrder([{ printed: "12/05/2026", iso: "2026-12-05", confirmed: false }])).toBeNull(); // not confirmed: no evidence
    expect(learnOrder([{ printed: "11/25/2026", iso: null, confirmed: false }, { printed: "25/11/2026", iso: null, confirmed: false }])).toBeNull(); // tie
  });

  it("reads an ambiguous date the supplier's way", () => {
    const e = { ...banks(), date: f("2026-12-05", 0.8), date_as_printed: "12/05/2026" }; // the model read it day first: 12 May? no, 5 Dec
    const mdySupplier = [{ printed: "11/28/2026", iso: "2026-11-28", confirmed: false }];
    const r = applyDateOrder({ ...e, date: f("2026-05-12", 0.8) }, mdySupplier, today);
    expect(r.date).toEqual({ value: "2026-12-05", confidence: 0.9 }); // month first: 5 December
    expect(r.date_order).toMatchObject({ order: "MDY", changed: true });
    // A day-first supplier keeps day first, and the date becomes surer.
    const dmy = applyDateOrder({ ...e, date: f("2026-05-12", 0.8) }, [{ printed: "28/11/2026", iso: null, confirmed: false }], today);
    expect(dmy.date).toEqual({ value: "2026-05-12", confidence: 0.9 });
  });

  it("leaves clear dates and confirmed dates alone", () => {
    const clear = { ...banks(), date_as_printed: "25/11/2026" };
    expect(applyDateOrder(clear, [{ printed: "11/28/2026", iso: null, confirmed: false }], today)).toBe(clear);
    const sure = { ...banks(), date: f("2026-12-05", 1), date_as_printed: "05/12/2026" };
    expect(applyDateOrder(sure, [{ printed: "11/28/2026", iso: null, confirmed: false }], today)).toBe(sure);
  });

  it("with nothing learned, picks the only plausible reading, to be checked", () => {
    // Sent 15 Jan 2026, printed 01/12/2026: day first would be 1 Dec 2026 (in the future), month first 12 Jan.
    const e = { ...banks(), date: f("2026-12-01", 0.9), date_as_printed: "01/12/2026" };
    const r = applyDateOrder(e, [], new Date("2026-01-15T12:00:00Z"));
    expect(r.date).toEqual({ value: "2026-01-12", confidence: 0.6 }); // shown in red to confirm
    // Both readings likely: nothing changes.
    const both = { ...banks(), date: f("2026-12-11", 0.9), date_as_printed: "11/12/2026" };
    expect(applyDateOrder(both, [], today)).toBe(both);
  });
});
