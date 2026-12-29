/**
 * Learning from the business's corrections (EXT-09). Everything here uses only the business's own
 * data, per supplier, and is pure so it can be tested without a database.
 *
 * - Lessons: what the business corrected on a reading. How a line's wording should read, what a
 *   supplier's name printed as, and numbers that were misread. Wording and names are applied to
 *   the supplier's next bills directly; all of them go to the model as examples.
 * - Trust: once a supplier's latest accepted bills needed no corrections, fields on its bills that
 *   were read with fair confidence aren't flagged. One corrected bill ends the run.
 */
import type { Extraction } from "./schema";
import type { Flag } from "./checks";
import { normName } from "./suppliers";

export type LessonKind = "wording" | "supplier_name" | "number";
export type Lesson = {
  id?: string;
  supplierName: string;
  kind: LessonKind;
  printed: string;
  readValue?: string | null;
  corrected: string;
  times?: number;
};

/** How printed text is compared: case, spacing and punctuation ignored (numbers and decimals kept). */
export const textKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]+/g, " ").replace(/\s+/g, " ").trim();
export const supplierKey = (s: string) => normName(s);

const NUMBER_FIELDS = { subtotal: "the subtotal", vat: "the VAT", total: "the total" } as const;
const sameNumber = (a: number | null | undefined, b: number | null | undefined) =>
  a === b || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 0.005);

/**
 * The lessons in one correction: compare the entry before and after. Only real changes count; a
 * field confirmed as it was read teaches nothing new. The supplier is the one after the change.
 */
export function lessonsFrom(before: Extraction, after: Extraction): Lesson[] {
  const supplier = after.supplier.value?.trim();
  if (!supplier) return [];
  const out: Lesson[] = [];

  // The supplier's name, as it printed (or was read) before the business corrected it.
  const was = before.supplier_match?.read ?? before.supplier.value;
  if (was && before.supplier.value !== after.supplier.value && supplierKey(was) && supplierKey(was) !== supplierKey(supplier))
    out.push({ supplierName: supplier, kind: "supplier_name", printed: was, corrected: supplier });

  for (const name of Object.keys(NUMBER_FIELDS) as (keyof typeof NUMBER_FIELDS)[]) {
    const a = before[name].value, b = after[name].value;
    if (a !== null && b !== null && !sameNumber(a, b))
      out.push({ supplierName: supplier, kind: "number", printed: name, readValue: a.toFixed(2), corrected: b.toFixed(2) });
  }

  after.lines.forEach((line, i) => {
    const old = before.lines[i];
    if (!old) return;
    // Wording: the plain description changed (the statement), or the line's text itself (the editor).
    const plain = line.plain?.trim();
    if (plain && plain !== (old.plain ?? "").trim() && textKey(old.description))
      out.push({ supplierName: supplier, kind: "wording", printed: old.description, corrected: plain });
    else if (line.description.trim() && textKey(line.description) !== textKey(old.description) && textKey(old.description))
      out.push({ supplierName: supplier, kind: "wording", printed: old.description, corrected: line.description.trim() });
    if (old.amount !== null && line.amount !== null && !sameNumber(old.amount, line.amount) && textKey(old.description))
      out.push({ supplierName: supplier, kind: "number", printed: old.description, readValue: old.amount.toFixed(2), corrected: line.amount.toFixed(2) });
  });
  return out;
}

/** A supplier name that printed this way before and was corrected: use the business's name (EXT-09). */
export function applySupplierNames(e: Extraction, lessons: Lesson[]): { extraction: Extraction; applied: string[] } {
  const read = e.supplier.value;
  if (!read || e.supplier.confidence === 1) return { extraction: e, applied: [] };
  const key = supplierKey(read);
  const hit = lessons.find((l) => l.kind === "supplier_name" && supplierKey(l.printed) === key);
  if (!hit || supplierKey(hit.corrected) === key) return { extraction: e, applied: [] };
  return {
    extraction: {
      ...e,
      supplier: { value: hit.corrected, confidence: Math.max(e.supplier.confidence, 0.95) },
      supplier_match: { read, matched: hit.corrected, score: 1, how: "name", reasons: ["corrected before"] },
    },
    applied: [`Supplier "${read}" is ${hit.corrected}`],
  };
}

/** Lines this supplier has printed before, worded the way the business corrected them (EXT-09). */
export function applyWording(e: Extraction, lessons: Lesson[]): { extraction: Extraction; applied: string[] } {
  const words = new Map<string, Lesson>();
  for (const l of lessons) if (l.kind === "wording") words.set(textKey(l.printed), l);
  if (!words.size) return { extraction: e, applied: [] };
  const applied: string[] = [];
  const lines = e.lines.map((line) => {
    const hit = words.get(textKey(line.description));
    if (!hit || line.plain === hit.corrected) return line;
    applied.push(`"${line.description}" is ${hit.corrected}`);
    return { ...line, plain: hit.corrected };
  });
  return applied.length ? { extraction: { ...e, lines }, applied } : { extraction: e, applied };
}

/** The examples sent to the model with a document: the business's latest corrections, by supplier. */
export function lessonsNote(lessons: Lesson[], max = 30): string {
  const pick = lessons.slice(0, max);
  if (!pick.length) return "";
  const say = (l: Lesson) => {
    if (l.kind === "supplier_name") return `the supplier printed as "${l.printed}" is "${l.corrected}"`;
    if (l.kind === "wording") return `"${l.printed}" means "${l.corrected}" (use this as the line's plain description)`;
    const what = l.printed in NUMBER_FIELDS ? NUMBER_FIELDS[l.printed as keyof typeof NUMBER_FIELDS] : `the amount for "${l.printed}"`;
    return `${what} was read as ${l.readValue} but was ${l.corrected}; read figures like these carefully`;
  };
  return (
    "\n\nThis business corrected earlier readings as below. When the same supplier or item appears, follow these corrections; " +
    "they don't change what you read on this document otherwise.\n" +
    pick.map((l) => `- ${l.supplierName}: ${say(l)}`).join("\n")
  );
}

/** One earlier document from a supplier, for deciding whether it's trusted. Newest first. */
export type TrustEvidence = { accepted: boolean; corrected: boolean; handwritten: boolean };

/**
 * Trusted once the latest `after` accepted bills from the supplier were all left as read, typed
 * rather than handwritten. Returns the run of clean bills too, for the Learned page.
 */
export function supplierTrust(evidence: TrustEvidence[], after: number): { trusted: boolean; streak: number } {
  let streak = 0;
  for (const d of evidence) {
    if (!d.accepted) continue;
    if (d.corrected || d.handwritten) break;
    streak++;
  }
  return { trusted: streak >= after, streak };
}

/**
 * Did the business change what was read? Confirming a value as it was, or picking an account, doesn't count.
 * Readings saved by older versions may lack a field or the lines: a missing value counts as blank.
 */
export function wasCorrected(read: Extraction | null | undefined, entry: Extraction | null | undefined): boolean {
  if (!read || !entry) return false;
  const val = (e: Extraction, k: string) => (e as unknown as Record<string, { value?: unknown } | undefined>)[k]?.value ?? null;
  for (const k of ["supplier", "date", "bill_no", "subtotal", "vat", "total"]) {
    const a = val(read, k), b = val(entry, k);
    if (typeof a === "number" || typeof b === "number" ? !sameNumber(a as number | null, b as number | null) : a !== b) {
      // A supplier name matched to the business's own spelling isn't a misreading.
      if (k === "supplier" && a && b && supplierKey(String(a)) === supplierKey(String(b))) continue;
      return true;
    }
  }
  const rl = Array.isArray(read.lines) ? read.lines : [];
  const el = Array.isArray(entry.lines) ? entry.lines : [];
  if (rl.length !== el.length) return true;
  return el.some((l, i) => !sameNumber(l?.amount ?? null, rl[i]?.amount ?? null) || textKey(String(l?.description ?? "")) !== textKey(String(rl[i]?.description ?? "")) || (!!l?.plain && (l.plain ?? "") !== (rl[i]?.plain ?? "")));
}

const confidenceOf = (e: Extraction, field: string | undefined): number | null => {
  if (!field) return null;
  const m = /^lines\.(\d+)$/.exec(field);
  if (m) return e.lines[Number(m[1])]?.confidence ?? null;
  const f = (e as unknown as Record<string, { confidence?: number } | undefined>)[field];
  return typeof f?.confidence === "number" ? f.confidence : null;
};

/**
 * For a trusted supplier: fields read with at least `threshold` confidence aren't called hard to
 * read. Missing values, totals that don't add up and every other check still show.
 */
export function trustFlags<F extends Pick<Flag, "code" | "field">>(e: Extraction, flags: F[], threshold: number): F[] {
  return flags.filter((f) => {
    if (f.code !== "LOW_CONFIDENCE") return true;
    const c = confidenceOf(e, f.field);
    return c === null || c < threshold;
  });
}
