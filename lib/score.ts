import type { Answer, Extraction, ScalarField } from "./extract/schema";
import { SCALAR_FIELDS } from "./extract/schema";

export type FieldScore = Record<ScalarField | "line_count" | "line_amounts" | "line_tax_codes", boolean | null>;
export type DocScore = { fields: FieldScore; core: boolean };

/** Normalise a supplier name: case, punctuation and common company suffixes. */
export function normalizeName(s: string) {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(inc|ltd|limited|co|company|llc|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Supplier counts as right if one normalised name contains the other ("Lashley & Waithe" ~ "Lashley and Waithe Fish Processors"). */
export function sameSupplier(a: string | null, b: string | null) {
  if (a === null || b === null) return a === b;
  const x = normalizeName(a);
  const y = normalizeName(b);
  return x.length > 0 && y.length > 0 && (x === y || x.includes(y) || y.includes(x));
}

const sameNumber = (a: number | null, b: number | null) =>
  a === null || b === null ? a === b : Math.abs(a - b) < 0.005;
const sameText = (a: string | null, b: string | null) =>
  a === null || b === null ? a === b : a.trim().toUpperCase() === b.trim().toUpperCase();

/** Match lines by amount, ignoring order. Returns pairs of [extracted index, answer index]. */
function pairLines(e: Extraction, a: Answer): [number, number][] {
  const used = new Set<number>();
  const pairs: [number, number][] = [];
  a.lines.forEach((al, ai) => {
    const ei = e.lines.findIndex((el, i) => !used.has(i) && sameNumber(el.amount, al.amount));
    if (ei >= 0) {
      used.add(ei);
      pairs.push([ei, ai]);
    }
  });
  return pairs;
}

/** Score one extraction against its answer key. A missing extraction scores every field wrong. */
export function scoreDoc(e: Extraction | null, a: Answer): DocScore {
  const fields = {} as FieldScore;
  for (const f of SCALAR_FIELDS) {
    if (!e) {
      fields[f] = false;
      continue;
    }
    const got = e[f].value as string | number | null;
    const want = a[f] as string | number | null;
    if (f === "supplier") fields[f] = sameSupplier(got as string | null, want as string | null);
    else if (typeof want === "number" || typeof got === "number") fields[f] = sameNumber(got as number | null, want as number | null);
    else fields[f] = sameText(got as string | null, want as string | null);
  }

  if (!e) {
    fields.line_count = fields.line_amounts = fields.line_tax_codes = a.lines.length ? false : null;
  } else if (a.lines.length === 0) {
    fields.line_count = e.lines.length === 0;
    fields.line_amounts = fields.line_tax_codes = null;
  } else {
    const pairs = pairLines(e, a);
    fields.line_count = e.lines.length === a.lines.length;
    fields.line_amounts = pairs.length === a.lines.length && e.lines.length === a.lines.length;
    const coded = a.lines.filter((l) => l.tax_code !== null).length;
    fields.line_tax_codes =
      coded === 0
        ? null
        : pairs.length === a.lines.length && pairs.every(([ei, ai]) => a.lines[ai].tax_code === null || e.lines[ei].tax_code === a.lines[ai].tax_code);
  }

  const core = Boolean(fields.supplier && fields.date && fields.total);
  return { fields, core };
}
