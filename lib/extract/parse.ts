import { normalizeReply } from "./normalize";
import { Extraction } from "./schema";

export type ParseResult =
  | { ok: true; data: Extraction }
  | { ok: false; error: string };

/** Pull the first JSON object out of a model's text, tolerating code fences. */
export function extractJsonText(text: string): string | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  return body.slice(start, end + 1);
}

/** Parse and validate a model's text against the Extraction schema (EXT-03). */
export function parseExtraction(text: string): ParseResult {
  const json = extractJsonText(text);
  if (!json) return { ok: false, error: "no JSON object found" };
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (e) {
    return { ok: false, error: `invalid JSON: ${(e as Error).message}` };
  }
  const result = Extraction.safeParse(normalizeReply(value));
  if (!result.success) {
    const issues = result.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    return { ok: false, error: issues };
  }
  return { ok: true, data: roundAmounts(result.data) };
}

const r2 = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);

function roundAmounts(e: Extraction): Extraction {
  return {
    ...e,
    subtotal: { ...e.subtotal, value: r2(e.subtotal.value) },
    vat: { ...e.vat, value: r2(e.vat.value) },
    total: { ...e.total, value: r2(e.total.value) },
    lines: e.lines.map((l) => ({
      ...l,
      unit_price: r2(l.unit_price),
      amount: r2(l.amount),
      tax_amount: r2(l.tax_amount),
    })),
  };
}
