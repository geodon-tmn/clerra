/**
 * Day/month order per supplier (EXT-08). Most Barbados documents print dates day first, but some
 * suppliers' systems print month first. A date like 05/12/2026 could be either.
 *
 * Each supplier's order is learned from their own documents:
 *  - a printed date that can only be one way round (25/11/2026 is day first, 11/25/2026 month first);
 *  - a date the business confirmed or corrected, compared with how it was printed.
 * An ambiguous date from that supplier is then read their way. Without anything learned, the date
 * stays day first, unless only the other reading is a plausible date for the document.
 */
import type { Extraction } from "./schema";
import { SETTINGS } from "../settings";

export type Order = "DMY" | "MDY";
export type DateEvidence = { printed: string | null; iso: string | null; confirmed: boolean };

/** "05/12/2026", "5-12-26", "05.12.2026 14:48" → its two leading numbers and the year. */
export function splitPrinted(s: string | null | undefined): { a: number; b: number; year: number } | null {
  const m = /(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{2,4})/.exec(s ?? "");
  if (!m) return null;
  let year = Number(m[3]);
  if (year < 100) year += 2000;
  const a = Number(m[1]), b = Number(m[2]);
  if (!a || !b) return null;
  return { a, b, year };
}

const iso = (y: number, m: number, d: number) => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 ? dt.toISOString().slice(0, 10) : null;
};
/** The printed date read each way round. */
export function readings(printed: string | null | undefined) {
  const p = splitPrinted(printed);
  if (!p) return null;
  return { DMY: iso(p.year, p.b, p.a), MDY: iso(p.year, p.a, p.b), ambiguous: p.a <= 12 && p.b <= 12 && p.a !== p.b };
}

/** What one earlier document says about its supplier's order, if anything. */
export function orderFrom(e: DateEvidence): Order | null {
  const r = readings(e.printed);
  if (!r) return null;
  if (r.DMY && !r.MDY) return "DMY";
  if (r.MDY && !r.DMY) return "MDY";
  if (r.ambiguous && e.confirmed && e.iso) return e.iso === r.MDY ? "MDY" : e.iso === r.DMY ? "DMY" : null;
  return null;
}

/** The supplier's order, from their earlier documents: a clear majority, or nothing. */
export function learnOrder(evidence: DateEvidence[]): { order: Order; seen: number } | null {
  let dmy = 0, mdy = 0;
  for (const e of evidence) {
    const o = orderFrom(e);
    if (o === "DMY") dmy++;
    if (o === "MDY") mdy++;
  }
  if (dmy === mdy) return null;
  return dmy > mdy ? { order: "DMY", seen: dmy } : { order: "MDY", seen: mdy };
}

const plausible = (isoDate: string | null, today: Date) => {
  if (!isoDate) return false;
  const age = (today.getTime() - new Date(`${isoDate}T00:00:00Z`).getTime()) / 86_400_000;
  return age >= -1 && age <= SETTINGS.recentDays;
};

/**
 * Read an ambiguous printed date the supplier's way. Returns the reading unchanged when the date
 * isn't ambiguous, the business already confirmed it, or there's nothing to go on.
 */
export function applyDateOrder(e: Extraction, evidence: DateEvidence[], today: Date): Extraction {
  const r = readings(e.date_as_printed);
  if (!r?.ambiguous || !r.DMY || !r.MDY || e.date.confidence === 1) return e;
  const learned = learnOrder(evidence);
  let order: Order | null = null;
  let basis = "";
  if (learned) {
    order = learned.order;
    basis = `${learned.seen} earlier ${learned.seen === 1 ? "document" : "documents"} from this supplier ${learned.order === "MDY" ? "put the month first" : "put the day first"}`;
  } else if (plausible(r.MDY, today) && !plausible(r.DMY, today)) {
    order = "MDY";
    basis = "only month-first gives a likely date";
  }
  if (!order) return e;
  const value = r[order]!;
  const changed = value !== e.date.value;
  // A learned order makes the date as sure as the reading itself; a plausibility guess stays to be checked.
  const confidence = learned ? Math.max(e.date.confidence, 0.9) : Math.min(e.date.confidence, 0.6);
  return { ...e, date: { value, confidence }, date_order: { order, basis, changed } };
}
