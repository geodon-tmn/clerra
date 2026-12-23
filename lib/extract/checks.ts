import type { Extraction } from "./schema";
import { SETTINGS } from "../settings";
import { adjustmentTotal } from "./adjustments";

export type Flag = {
  code:
    | "NOT_RECEIPT"
    | "HANDWRITTEN"
    | "LOW_CONFIDENCE"
    | "MISSING_FIELD"
    | "TOTAL_MISMATCH"
    | "LINES_MISMATCH"
    | "VAT_RATE"
    | "FUTURE_DATE"
    | "OLD_DATE"
    | "VAT_INFERRED"
    | "SUPPLIER_GUESS"
    | "ACCOUNT_NOT_IN_CHART";
  message: string;
  field?: string;
};

const close = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol + 1e-9;
const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

/**
 * Automatic checks on one extraction (VAL-02 to VAL-05, LIN-03, LIN-06).
 * `today` is passed in so the checks are testable.
 */
export function runChecks(e: Extraction, today: Date = new Date()): Flag[] {
  const flags: Flag[] = [];
  const s = SETTINGS;

  if (!e.is_receipt) flags.push({ code: "NOT_RECEIPT", message: "Doesn't look like a receipt, bill or invoice." });
  if (e.handwritten) flags.push({ code: "HANDWRITTEN", message: "Handwritten: check numbers and the year." });

  // VAL-04: required fields present and confident.
  const required = ["supplier", "date", "total"] as const;
  for (const name of required) {
    const f = e[name];
    if (f.value === null) flags.push({ code: "MISSING_FIELD", field: name, message: `${name} is missing.` });
    else if (name === "supplier" && e.supplier_match && f.confidence < s.confidenceThreshold)
      flags.push({ code: "SUPPLIER_GUESS", field: "supplier", message: `Supplier suggested as ${e.supplier_match.matched} (${e.supplier_match.reasons.join(", ")}); read as ${e.supplier_match.read ?? "nothing"}.` });
    else if (f.confidence < s.confidenceThreshold)
      flags.push({ code: "LOW_CONFIDENCE", field: name, message: `${name} read with low confidence (${f.confidence.toFixed(2)}).` });
  }
  for (const name of ["bill_no", "subtotal", "vat"] as const) {
    const f = e[name];
    if (f.value !== null && f.confidence < s.confidenceThreshold)
      flags.push({ code: "LOW_CONFIDENCE", field: name, message: `${name} read with low confidence (${f.confidence.toFixed(2)}).` });
  }
  e.lines.forEach((l, i) => {
    if (l.confidence < s.confidenceThreshold)
      flags.push({ code: "LOW_CONFIDENCE", field: `lines.${i}`, message: `Line ${i + 1} read with low confidence.` });
  });

  const total = e.total.value;
  const subtotal = e.subtotal.value;
  const vat = e.vat.value;

  // Other charges after VAT (a deposit, discount, delivery, rounding) count towards the total (LIN-07).
  const adj = adjustmentTotal(e);
  const adjText = adj ? ` + other charges ${adj.toFixed(2)}` : "";

  // VAL-02: subtotal + VAT (+ other charges) = total.
  if (total !== null && subtotal !== null && vat !== null && !close(subtotal + vat + adj, total, s.amountTolerance)) {
    flags.push({ code: "TOTAL_MISMATCH", message: `Subtotal ${subtotal.toFixed(2)} + VAT ${vat.toFixed(2)}${adjText} ≠ total ${total.toFixed(2)}.` });
  }

  // LIN-03: lines (plus VAT) add up to the total.
  const amounts = e.lines.map((l) => l.amount).filter((a): a is number => a !== null);
  if (total !== null && amounts.length === e.lines.length && amounts.length > 0) {
    const lineSum = sum(amounts);
    const lineTax = sum(e.lines.map((l) => l.tax_amount ?? 0));
    const docVat = vat ?? lineTax;
    const matches =
      close(lineSum + adj, total, s.lineTolerance) || // lines already include VAT
      close(lineSum + docVat + adj, total, s.lineTolerance); // lines are net of VAT
    if (!matches)
      flags.push({ code: "LINES_MISMATCH", message: `Lines add up to ${lineSum.toFixed(2)}${docVat ? ` + VAT ${docVat.toFixed(2)}` : ""}${adjText}, but the total is ${total.toFixed(2)}.` });
  }

  // VAL-03: VAT matches the standard rate on standard-rated lines.
  if (vat !== null && vat > 0) {
    const taxable = sum(e.lines.filter((l) => l.tax_code === "VAT_17_5").map((l) => l.amount ?? 0));
    // VAT added on top of the prices, or already included in them.
    const onTop = taxable * s.vatRate;
    const included = (taxable * s.vatRate) / (1 + s.vatRate);
    if (taxable > 0 && !close(onTop, vat, s.lineTolerance) && !close(included, vat, s.lineTolerance)) {
      flags.push({ code: "VAT_RATE", message: `VAT ${vat.toFixed(2)} isn't ${(s.vatRate * 100).toFixed(1)}% of standard-rated lines (${taxable.toFixed(2)}).` });
    }
  }

  // VAL-04 for dates: a date read with fair confidence that falls where receipts' dates fall
  // (on or shortly before the day it was sent) is accepted rather than called hard to read.
  if (e.date.value && !e.handwritten && e.date.confidence >= s.dateConfidenceThreshold) {
    const age = (today.getTime() - new Date(`${e.date.value}T00:00:00Z`).getTime()) / 86_400_000;
    if (age >= -1 && age <= s.recentDays) {
      const i = flags.findIndex((f) => f.code === "LOW_CONFIDENCE" && f.field === "date");
      if (i >= 0) flags.splice(i, 1);
    }
  }

  // EXP-05: the account must be one of the business's own, or the import is rejected.
  if (e.account_status === "unmatched")
    flags.push({ code: "ACCOUNT_NOT_IN_CHART", field: "suggested_category", message: `${e.suggested_category.value ?? "The account"} isn't in the chart of accounts.` });

  // VAL-05: dates in the future or older than the allowed window.
  if (e.date.value) {
    const d = new Date(`${e.date.value}T00:00:00Z`);
    const days = (today.getTime() - d.getTime()) / 86_400_000;
    if (days < -1) flags.push({ code: "FUTURE_DATE", field: "date", message: "Date is in the future." });
    else if (days > s.maxAgeDays) flags.push({ code: "OLD_DATE", field: "date", message: `Date is more than ${s.maxAgeDays} days old.` });
  }

  return flags;
}
