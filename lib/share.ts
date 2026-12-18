import type { Answer, Extraction, ScalarField } from "./extract/schema";
import type { Flag } from "./extract/checks";
import { scoreDoc } from "./score";

/** One model's reading of one test document, with the saved correct answer. */
export type ShareRow = {
  key: string;
  provider: string;
  model: string;
  promptVersion: string;
  extraction: Extraction | null;
  flags: Flag[];
  error: string | null;
  answer: Answer;
};

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "(blank)" : typeof v === "number" ? v.toFixed(2) : String(v));
const sameNum = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 0.005);
const cell = (s: string) => s.replace(/\|/g, "/").replace(/\n/g, " ");

const FIELDS: [ScalarField, string][] = [
  ["supplier", "Supplier"], ["date", "Date"], ["total", "Total"], ["bill_no", "Bill no."],
  ["subtotal", "Subtotal"], ["vat", "VAT"], ["currency", "Currency"], ["payment_status", "Paid/unpaid"],
];

/** Line-level differences between what was read and the answer key. */
function lineMisses(e: Extraction, a: Answer): string[] {
  const out: string[] = [];
  if (e.lines.length !== a.lines.length) out.push(`read ${e.lines.length} lines, correct is ${a.lines.length}`);
  const used = new Set<number>();
  a.lines.forEach((al) => {
    const i = e.lines.findIndex((el, j) => !used.has(j) && sameNum(el.amount, al.amount));
    if (i < 0) {
      out.push(`missed line "${al.description}" ${show(al.amount)}`);
      return;
    }
    used.add(i);
    const el = e.lines[i];
    if (al.tax_code !== null && el.tax_code !== al.tax_code) out.push(`"${al.description}": VAT code read ${show(el.tax_code)}, correct ${al.tax_code}`);
    if (al.tax_amount !== null && !sameNum(el.tax_amount, al.tax_amount)) out.push(`"${al.description}": VAT read ${show(el.tax_amount)}, correct ${show(al.tax_amount)}`);
  });
  e.lines.forEach((el, j) => {
    if (!used.has(j)) out.push(`extra line read: "${el.description}" ${show(el.amount)}`);
  });
  return out;
}

/**
 * A report safe to paste into chat: what each model got wrong, with the read and
 * correct values. No images and no file names; documents are named by a short ID.
 */
export function buildShareReport(rows: ShareRow[], title: string): string {
  const out: string[] = [`# Clerra extraction results to share`, ``, title, ``];
  const providers = [...new Set(rows.map((r) => `${r.provider}|${r.model}`))];
  const docs = [...new Set(rows.map((r) => r.key))];

  out.push(`## Summary`, ``, `| Model | Documents | Supplier, date and total all right | Fully right | Errors |`, `| --- | --- | --- | --- | --- |`);
  for (const p of providers) {
    const rs = rows.filter((r) => `${r.provider}|${r.model}` === p);
    const scores = rs.map((r) => scoreDoc(r.extraction, r.answer));
    const core = scores.filter((s) => s.core).length;
    const full = scores.filter((s) => Object.values(s.fields).every((v) => v !== false)).length;
    const [prov, model] = p.split("|");
    out.push(`| ${prov} (${model}) | ${rs.length} | ${core} of ${rs.length} | ${full} of ${rs.length} | ${rs.filter((r) => r.error).length} |`);
  }
  out.push(``);

  out.push(`## Misses`, ``);
  let any = false;
  for (const key of docs) {
    const id = `doc-${key.slice(0, 6)}`;
    const docRows = rows.filter((r) => r.key === key);
    const a = docRows[0].answer;
    const header = `### ${id}${a.handwritten ? " (handwritten)" : ""} · ${show(a.supplier)} · ${show(a.total)}${a.note ? ` · note: ${cell(a.note)}` : ""}`;
    const blocks: string[] = [];
    for (const r of docRows) {
      const misses: string[] = [];
      if (r.error || !r.extraction) misses.push(`error: ${r.error ?? "no extraction"}`);
      else {
        for (const [f, label] of FIELDS) {
          const read = r.extraction[f] as { value: string | number | null; confidence: number };
          const got = read.value;
          const want = r.answer[f] as string | number | null;
          const s = scoreDoc(r.extraction, r.answer).fields[f];
          if (s === false) misses.push(`${label}: read ${show(got)}, correct ${show(want)} (confidence ${read.confidence.toFixed(2)})`);
        }
        misses.push(...lineMisses(r.extraction, r.answer));
      }
      if (misses.length) {
        const flags = r.flags.length ? `  \n  Flags raised: ${[...new Set(r.flags.map((f) => f.code))].join(", ")}` : "  \n  No flags raised";
        blocks.push(`- **${r.provider} (${r.model}, prompt ${r.promptVersion})**${flags}\n${misses.map((m) => `  - ${cell(m)}`).join("\n")}`);
      }
    }
    if (blocks.length) {
      any = true;
      out.push(header, ``, ...blocks, ``);
    }
  }
  if (!any) out.push(`No misses: every model read every document correctly.`, ``);
  return out.join("\n");
}
