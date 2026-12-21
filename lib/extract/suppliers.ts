/**
 * Supplier recognition (EXT-07). Two steps, both using only the business's own data:
 *
 * 1. Name matching: the name read from the receipt is compared with the business's supplier list
 *    (imported from their books) and with suppliers on their earlier documents, including names
 *    the business corrected before. A close match is used in place of the name as read.
 * 2. Pattern recognition: when the name is missing, unclear or unknown, earlier documents are
 *    compared on what else identifies a supplier: phone number, VAT registration number, the style
 *    of the bill number, and the items bought. A strong likeness suggests the supplier.
 *
 * Whatever is suggested rather than plainly matched is marked for the business to confirm, and the
 * name as read is kept (supplier_match.read).
 */
import type { Extraction } from "./schema";

/** One earlier document: the supplier name the business ended up with, and what else it showed. */
export type SupplierHistory = {
  supplier: string;
  /** Names the receipts showed before matching or correcting ("ISL PRODUCE LTD"). */
  readAs: string[];
  phone: string | null;
  vatNumber: string | null;
  billNo: string | null;
  items: string[];
};

export type SupplierMatch = { read: string | null; matched: string; score: number; how: "name" | "history"; reasons: string[] };

const LEGAL = /\b(ltd|limited|inc|incorporated|co|company|corp|corporation|llc|plc|srl|the|and|enterprises?|trading|barbados|bb)\b/g;
export const normName = (s: string) =>
  s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(LEGAL, " ").replace(/\s+/g, " ").trim();
const compact = (s: string) => normName(s).replace(/ /g, "");

function levenshtein(a: string, b: string) {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** How alike two supplier names are, 0 to 1, ignoring case, punctuation and words like "Ltd". */
export function nameSimilarity(a: string, b: string) {
  const ca = compact(a), cb = compact(b);
  if (!ca || !cb) return 0;
  if (ca === cb) return 1;
  const edit = 1 - levenshtein(ca, cb) / Math.max(ca.length, cb.length);
  const ta = normName(a).split(" "), tb = normName(b).split(" ");
  // Words that match, allowing abbreviations ("isl" for "island") and small misreads.
  const hit = (t: string, others: string[]) => others.some((o) => o === t || (t.length >= 3 && o.startsWith(t)) || (o.length >= 3 && t.startsWith(o)) || (t.length >= 5 && levenshtein(t, o) <= 1));
  const words = (ta.filter((t) => hit(t, tb)).length + tb.filter((t) => hit(t, ta)).length) / (ta.length + tb.length);
  // One name wholly inside the other ("Island Produce" in "Island Produce Wholesale").
  const inside = ca.length >= 5 && cb.length >= 5 && (ca.includes(cb) || cb.includes(ca)) ? 0.9 : 0;
  return Math.max(edit, words * 0.95, inside);
}

const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
const samePhone = (a: string | null, b: string | null) => {
  const x = digits(a), y = digits(b);
  return x.length >= 7 && y.length >= 7 && x.slice(-7) === y.slice(-7);
};
const sameVat = (a: string | null, b: string | null) => {
  const x = (a ?? "").toUpperCase().replace(/[^A-Z0-9]/g, ""), y = (b ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return x.length >= 5 && x === y;
};
/** "INV-10234" → letters prefix "INV", shape "AAA-99999". */
const billShape = (s: string) => s.toUpperCase().replace(/[A-Z]/g, "A").replace(/\d/g, "9");
const billPrefix = (s: string) => (/^[A-Za-z]{2,}/.exec(s.trim())?.[0] ?? "").toUpperCase();
const STOP = new Set(["at", "per", "lb", "lbs", "kg", "g", "x", "each", "ea", "pcs", "pc", "case", "cs", "bag", "box", "and", "the", "of", "for", "with", "qty"]);
const itemWords = (items: string[]) => new Set(items.flatMap((d) => d.toLowerCase().replace(/[^a-z ]+/g, " ").split(/\s+/)).filter((w) => w.length >= 3 && !STOP.has(w)));

/** Best supplier by name among the business's list and earlier documents. */
export function matchByName(read: string, names: string[], history: SupplierHistory[]) {
  let best: { name: string; score: number; via: string } | null = null;
  const consider = (candidate: string, label: string, via: string) => {
    const score = nameSimilarity(read, candidate);
    if (!best || score > best.score) best = { name: label, score, via };
  };
  for (const n of names) consider(n, n, "your supplier list");
  for (const h of history) {
    consider(h.supplier, h.supplier, "earlier receipts");
    for (const r of h.readAs) if (r && r !== h.supplier) consider(r, h.supplier, "a name you corrected before");
  }
  return best as { name: string; score: number; via: string } | null;
}

/** Best supplier from other things the receipt shares with earlier ones. */
export function guessFromHistory(e: Extraction, history: SupplierHistory[]) {
  const words = itemWords(e.lines.map((l) => l.description));
  const bill = e.bill_no.value?.trim() ?? "";
  const scores = new Map<string, { score: number; reasons: Set<string> }>();
  for (const h of history) {
    let score = 0;
    const reasons = new Set<string>();
    if (sameVat(e.supplier_details?.vat_number ?? null, h.vatNumber)) { score += 0.95; reasons.add("same VAT number"); }
    if (samePhone(e.supplier_details?.phone ?? null, h.phone)) { score += 0.9; reasons.add("same phone number"); }
    if (bill.length >= 4 && h.billNo && billShape(bill) === billShape(h.billNo)) {
      const p = billPrefix(bill);
      if (p && p === billPrefix(h.billNo)) { score += 0.35; reasons.add("same bill number style"); }
      else { score += 0.1; }
    }
    if (words.size >= 2) {
      const theirs = itemWords(h.items);
      const shared = [...words].filter((w) => theirs.has(w)).length;
      const overlap = shared / Math.min(words.size, Math.max(theirs.size, 1));
      if (shared >= 2 && overlap >= 0.3) { score += 0.5 * Math.min(1, overlap); reasons.add("same items as earlier bills"); }
    }
    if (e.supplier.value) score += 0.4 * nameSimilarity(e.supplier.value, h.supplier);
    const prev = scores.get(h.supplier);
    if (!prev || score > prev.score) scores.set(h.supplier, { score: Math.min(1, score), reasons });
  }
  let best: { name: string; score: number; reasons: string[] } | null = null;
  for (const [name, v] of scores) if (!best || v.score > best.score) best = { name, score: v.score, reasons: [...v.reasons] };
  return best;
}

export const NAME_SURE = 0.88; // use the listed name; it's the same supplier
export const NAME_LIKELY = 0.72; // use it, but ask the business to confirm
export const HISTORY_LIKELY = 0.6;
export const GUESS_CONFIDENCE = 0.6; // below the 0.85 threshold, so it shows in red with ✓

/**
 * Apply supplier recognition to a reading. Returns the reading unchanged when nothing better is
 * found. A name already confirmed by the business (confidence 1) is never changed.
 */
export function recogniseSupplier(e: Extraction, names: string[], history: SupplierHistory[]): Extraction {
  const read = e.supplier.value?.trim() || null;
  if (e.supplier.confidence === 1 && read) return e;
  const withMatch = (matched: string, confidence: number, m: Omit<SupplierMatch, "read" | "matched">): Extraction => ({
    ...e,
    supplier: { value: matched, confidence },
    supplier_match: { read, matched, ...m },
  });
  if (read) {
    const byName = matchByName(read, names, history);
    if (byName && byName.score >= NAME_SURE) {
      if (byName.name === read) return e;
      return withMatch(byName.name, Math.max(e.supplier.confidence, 0.9), { score: byName.score, how: "name", reasons: [`matches ${byName.name} on ${byName.via}`] });
    }
    if (byName && byName.score >= NAME_LIKELY)
      return withMatch(byName.name, GUESS_CONFIDENCE, { score: byName.score, how: "name", reasons: [`looks like ${byName.name} on ${byName.via}`] });
    // A clear name we haven't seen is a new supplier: keep it.
    if (e.supplier.confidence >= 0.85) return e;
  }
  const guess = guessFromHistory(e, history);
  if (guess && guess.score >= HISTORY_LIKELY && guess.reasons.length)
    return withMatch(guess.name, GUESS_CONFIDENCE, { score: guess.score, how: "history", reasons: guess.reasons });
  return e;
}
