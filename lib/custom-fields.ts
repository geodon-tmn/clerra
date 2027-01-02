import { z } from "zod";

/**
 * Custom fields (ADM-08): up to three extra details per business, named by an admin when the
 * business is set up or later: "Unit" for a property manager, "Job" for a contractor, "Vehicle"
 * for a fleet. Each can have a list of allowed values and can be required.
 *
 * The business writes the value on the receipt (e.g. the unit number). The reader copies every
 * handwritten note into `annotations`; Clerra matches those notes to the field's values here, so
 * the prompt stays the same for every business. A required field that's missing or doesn't match
 * the list needs attention, and every value is in the statement, search and exports.
 */
export const MAX_CUSTOM_FIELDS = 3;
export const MAX_FIELD_VALUES = 500;

export const CustomField = z.object({
  /** Stable id, kept when the label changes, so stored values stay attached. */
  key: z.string().regex(/^[a-z0-9_]{1,40}$/),
  label: z.string().trim().min(1, "Name the field").max(40, "Keep the name under 40 characters"),
  /** Allowed values, as the business writes them (empty means any text). */
  values: z.array(z.string().trim().min(1).max(60)).max(MAX_FIELD_VALUES),
  required: z.boolean(),
});
export type CustomField = z.infer<typeof CustomField>;
export const CustomFields = z.array(CustomField).max(MAX_CUSTOM_FIELDS);

/** What an entry holds for each field (by key). */
export type CustomValues = Record<string, string | null>;
/** A value someone set or confirmed on the entry; it always wins over what was read. */
export type CustomEntry = Record<string, { value: string | null; confidence: number }>;
export type Annotation = { text: string; confidence: number };
export type CustomFlag = { code: "CUSTOM_MISSING" | "CUSTOM_UNKNOWN" | "CUSTOM_UNSURE"; message: string; field: string };

/** Below this, a matched handwritten value still asks for a look. */
export const CUSTOM_SURE = 0.6;

export const slugKey = (label: string, taken: Set<string>) => {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "field";
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}_${i}`;
  return key;
};

/** Split what an admin typed into values: one per line or separated by commas, without repeats. */
export function parseValues(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[\n,;]+/)) {
    const v = raw.trim();
    if (!v || seen.has(norm(v))) continue;
    seen.add(norm(v));
    out.push(v);
  }
  return out;
}

/** "Unit A-203", "apt # a203", "A203" → "A203". */
export function norm(s: string) {
  return s
    .toUpperCase()
    .replace(/^\s*(UNIT|UNITS|APT|APARTMENT|ROOM|RM|VILLA|NO\.?|NUMBER|#)\s*[:.#-]?\s*/, "")
    .replace(/[^A-Z0-9]/g, "");
}

/** The listed value a note refers to, if exactly one fits. */
export function matchValue(text: string, values: string[]): { value: string | null; candidates: string[] } {
  const n = norm(text);
  if (!n) return { value: null, candidates: [] };
  const exact = values.filter((v) => norm(v) === n);
  if (exact.length === 1) return { value: exact[0], candidates: exact };
  // A note with more in it ("A203 balcony", "for unit AS401"): whole-word matches only.
  const words = new Set(text.toUpperCase().split(/[^A-Z0-9-]+/).map((w) => w.replace(/-/g, "")).filter(Boolean));
  const within = values.filter((v) => words.has(norm(v)));
  return within.length === 1 ? { value: within[0], candidates: within } : { value: null, candidates: within };
}

/** The listed value someone typed, in the list's own spelling; null when it isn't on the list. */
export function canonicalValue(field: CustomField, typed: string): string | null {
  if (!field.values.length) return typed.trim() || null;
  return matchValue(typed, field.values).value;
}

/**
 * Each field's value for an entry, and what needs a look: a value set or confirmed on the entry
 * wins; otherwise the handwritten notes are matched to the field's values.
 */
export function resolveCustom(
  fields: CustomField[],
  reading: { annotations?: Annotation[] | null; custom?: CustomEntry | null; notes?: string | null; lines?: { custom?: Record<string, string | null> }[] },
): { values: CustomValues; flags: CustomFlag[] } {
  const bill = resolveBill(fields, reading);
  // A receipt split across units (ADM-09): each line has its own value, and the bill shows them all.
  const lines = reading.lines ?? [];
  const values = { ...bill.values };
  let flags = bill.flags;
  for (const f of fields) {
    if (!isSplit(lines, f.key)) continue;
    const field = `custom.${f.key}`;
    flags = flags.filter((x) => x.field !== field);
    const own = lines.map((l) => l.custom?.[f.key] ?? null);
    values[f.key] = splitLabel(own);
    if (f.required && own.some((v) => v === null)) flags.push({ code: "CUSTOM_MISSING", field, message: `Some items have no ${f.label.toLowerCase()}. Add it to each.` });
  }
  return { values, flags };
}

/** Whether a receipt's lines carry their own values for a field (it's split, ADM-09). */
export const isSplit = (lines: { custom?: Record<string, string | null> | null }[], key: string) => lines.some((l) => l.custom && key in l.custom);

/** "A203 + A302": each value once, in list order as written. */
export function splitLabel(values: (string | null)[]) {
  const seen = [...new Set(values.filter((v): v is string => !!v))];
  return seen.length ? seen.join(" + ") : null;
}

function resolveBill(
  fields: CustomField[],
  reading: { annotations?: Annotation[] | null; custom?: CustomEntry | null },
): { values: CustomValues; flags: CustomFlag[] } {
  const values: CustomValues = {};
  const flags: CustomFlag[] = [];
  const notes = (reading.annotations ?? []).filter((a) => a.text?.trim());
  for (const f of fields) {
    const field = `custom.${f.key}`;
    const set = reading.custom?.[f.key];
    if (set && set.confidence >= 1) {
      values[f.key] = set.value;
      if (set.value === null && f.required) flags.push({ code: "CUSTOM_MISSING", field, message: `Add the ${f.label.toLowerCase()}.` });
      continue;
    }
    if (!f.values.length) {
      // Any text: one note is the value; more than one could be anything, so ask.
      const only = notes.length === 1 ? notes[0] : null;
      values[f.key] = only?.text.trim() ?? null;
      if (!only && f.required) flags.push({ code: notes.length ? "CUSTOM_UNKNOWN" : "CUSTOM_MISSING", field, message: notes.length ? `Several notes on the receipt: choose the ${f.label.toLowerCase()}.` : `No ${f.label.toLowerCase()} written on the receipt. Add it.` });
      else if (only && only.confidence < CUSTOM_SURE) flags.push({ code: "CUSTOM_UNSURE", field, message: `The ${f.label.toLowerCase()} was hard to read. Check it.` });
      continue;
    }
    const hits = new Map<string, number>();
    const unmatched: string[] = [];
    for (const a of notes) {
      const m = matchValue(a.text, f.values);
      if (m.value) hits.set(m.value, Math.max(hits.get(m.value) ?? 0, a.confidence));
      else if (/\d/.test(a.text) && a.text.trim().length <= 20) unmatched.push(a.text.trim());
    }
    if (hits.size === 1) {
      const [[value, confidence]] = [...hits];
      values[f.key] = value;
      if (confidence < CUSTOM_SURE) flags.push({ code: "CUSTOM_UNSURE", field, message: `The ${f.label.toLowerCase()} looks like ${value}, but was hard to read. Check it.` });
    } else {
      values[f.key] = null;
      if (hits.size > 1) flags.push({ code: "CUSTOM_UNKNOWN", field, message: `More than one ${f.label.toLowerCase()} written (${[...hits.keys()].join(", ")}). Set the ${f.label.toLowerCase()} on each item, or choose one for the whole receipt.` });
      else if (unmatched.length) flags.push({ code: "CUSTOM_UNKNOWN", field, message: `${f.label} "${unmatched[0]}" isn't on your list. Choose one.` });
      else if (f.required) flags.push({ code: "CUSTOM_MISSING", field, message: `No ${f.label.toLowerCase()} written on the receipt. Add it.` });
    }
  }
  return { values, flags };
}
