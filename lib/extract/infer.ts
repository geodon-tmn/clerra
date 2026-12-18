import type { Extraction } from "./schema";
import { SETTINGS } from "../settings";

export type Inference = { field: string; message: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const close = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol + 1e-9;

/** Confidence given to a worked-out VAT figure, below the review threshold so a person always sees it. */
const INFERRED_CONFIDENCE = 0.8;

/**
 * Work out VAT the document doesn't print, at the standard rate in settings (LIN-02).
 *
 * - A line marked 17.5% with no VAT amount gets one.
 * - A document with no VAT total gets one from its 17.5% lines.
 * - Whether prices already include VAT is decided from the total: if the lines
 *   alone add up to the total, VAT is inside the prices (amount × rate ÷ (1 + rate));
 *   otherwise VAT is added on top (amount × rate).
 *
 * Returns a new extraction; the model's raw response is kept separately (AUD-02).
 */
export function inferVat(e: Extraction, rate: number = SETTINGS.vatRate): { extraction: Extraction; inferred: Inference[] } {
  const inferred: Inference[] = [];
  const taxableLines = e.lines.filter((l) => l.tax_code === "VAT_17_5" && l.amount !== null);
  const missingLineTax = taxableLines.some((l) => l.tax_amount === null);
  // No 17.5% lines to work from: if the bill shows a subtotal and a total whose difference is
  // the standard rate, that difference is the VAT.
  if (taxableLines.length === 0) {
    const { value: subtotal } = e.subtotal;
    const { value: total } = e.total;
    if (e.vat.value === null && subtotal !== null && total !== null && subtotal > 0) {
      const diff = r2(total - subtotal);
      if (diff > 0 && close(diff, subtotal * rate, SETTINGS.lineTolerance)) {
        inferred.push({ field: "vat", message: `VAT not printed, worked out as ${diff.toFixed(2)} (total minus subtotal, ${(rate * 100).toFixed(1)}%).` });
        return { extraction: { ...e, vat: { value: diff, confidence: INFERRED_CONFIDENCE } }, inferred };
      }
    }
    return { extraction: e, inferred };
  }
  if (e.vat.value !== null && !missingLineTax) return { extraction: e, inferred };

  const taxable = r2(taxableLines.reduce((s, l) => s + (l.amount ?? 0), 0));
  const allAmounts = e.lines.every((l) => l.amount !== null);
  const lineSum = r2(e.lines.reduce((s, l) => s + (l.amount ?? 0), 0));
  const total = e.total.value;

  // Decide whether line prices include VAT. Without a total to test against, assume VAT is added on top.
  let inclusive = false;
  if (total !== null && allAmounts) {
    const addedOn = r2(taxable * rate);
    if (close(lineSum, total, SETTINGS.lineTolerance)) inclusive = true;
    else if (close(lineSum + addedOn, total, SETTINGS.lineTolerance)) inclusive = false;
  }
  const vatOn = (amount: number) => r2(inclusive ? (amount * rate) / (1 + rate) : amount * rate);
  const pct = `${(rate * 100).toFixed(1)}%`;
  const how = inclusive ? `included in the price at ${pct}` : `added at ${pct}`;

  const lines = e.lines.map((l, i) => {
    if (l.tax_code !== "VAT_17_5" || l.amount === null || l.tax_amount !== null) return l;
    inferred.push({ field: `lines.${i}`, message: `Line ${i + 1}: VAT not printed, worked out as ${vatOn(l.amount).toFixed(2)} (${how}).` });
    return { ...l, tax_amount: vatOn(l.amount) };
  });

  let vat = e.vat;
  if (e.vat.value === null) {
    const value = r2(lines.filter((l) => l.tax_code === "VAT_17_5").reduce((s, l) => s + (l.tax_amount ?? 0), 0));
    vat = { value, confidence: INFERRED_CONFIDENCE };
    inferred.push({ field: "vat", message: `VAT not printed, worked out as ${value.toFixed(2)} (${how}).` });
  }

  return { extraction: { ...e, lines, vat }, inferred };
}
