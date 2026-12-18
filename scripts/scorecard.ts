/**
 * Scorecard: run every test document through each configured model and score
 * it against its answer key.
 *
 *   npm run scorecard                       # all configured models, all documents
 *   npm run scorecard -- --providers anthropic,openai --limit 10
 *   npm run scorecard -- --share            # also write a report to paste into the chat
 */
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { configuredProviders } from "../lib/extract/providers";
import { prepareFile } from "../lib/extract/prepare";
import { runExtraction, type RunResult } from "../lib/extract/run";
import { scoreDoc, type DocScore, type FieldScore } from "../lib/score";
import { DIRS, keyOf, listReceipts, loadAnswer, saveRun } from "../lib/store";
import { PROMPT_VERSION } from "../lib/extract/prompt";
import { buildShareReport } from "../lib/share";

if (existsSync(".env")) process.loadEnvFile(".env");

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const wanted = arg("providers")?.split(",");
const limit = Number(arg("limit") ?? Infinity);
const share = args.includes("--share");

type Row = { file: string; provider: string; result: RunResult; score: DocScore; handwritten: boolean; answer: Awaited<ReturnType<typeof loadAnswer>> & object };

const FIELD_LABELS: [keyof FieldScore, string][] = [
  ["supplier", "Supplier"], ["date", "Date"], ["total", "Total"], ["bill_no", "Bill no."],
  ["subtotal", "Subtotal"], ["vat", "VAT"], ["currency", "Currency"], ["payment_status", "Paid/unpaid"],
  ["line_count", "Line count"], ["line_amounts", "Line amounts"], ["line_tax_codes", "Line VAT codes"],
];

const pct = (n: number, d: number) => (d === 0 ? "—" : `${Math.round((n / d) * 100)}%`);

async function main() {
  const providers = configuredProviders().filter((p) => !wanted || wanted.includes(p.id));
  if (providers.length === 0) {
    console.error("No models configured. Set the API key and model name for at least one provider (see README).");
    process.exit(1);
  }

  const files = (await listReceipts()).slice(0, limit);
  const docs: { file: string; answer: NonNullable<Awaited<ReturnType<typeof loadAnswer>>> }[] = [];
  const missing: string[] = [];
  for (const file of files) {
    const answer = await loadAnswer(keyOf(file));
    if (answer) docs.push({ file, answer });
    else missing.push(file);
  }
  if (docs.length === 0) {
    console.error(`No documents with answer keys in ${DIRS.receipts}. Save some from the lab first.`);
    process.exit(1);
  }

  console.log(`Scoring ${docs.length} documents with ${providers.map((p) => `${p.id} (${p.model})`).join(", ")}, prompt ${PROMPT_VERSION}`);
  if (missing.length) console.log(`Skipping ${missing.length} without an answer key: ${missing.join(", ")}`);

  const rows: Row[] = [];
  for (const { file, answer } of docs) {
    const bytes = await fs.readFile(path.join(DIRS.receipts, file));
    const prepared = await prepareFile(file, bytes);
    const results = await Promise.all(providers.map((p) => runExtraction(p, prepared)));
    for (const result of results) {
      await saveRun(keyOf(file), { ...result, fileName: file });
      const score = scoreDoc(result.extraction, answer);
      rows.push({ file, provider: result.provider, result, score, handwritten: Boolean(answer.handwritten), answer });
      console.log(`  ${score.core ? "✓" : "✗"} ${result.provider.padEnd(10)} ${file}${result.error ? `  (${result.error})` : ""}`);
    }
  }

  const lines: string[] = [];
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  lines.push(`# Extraction scorecard`, ``, `${new Date().toISOString()} · prompt ${PROMPT_VERSION} · ${docs.length} documents`, ``);

  const header = ["Measure", ...providers.map((p) => `${p.id} (${p.model})`)];
  const table: string[][] = [];
  const by = (id: string) => rows.filter((r) => r.provider === id);

  table.push(["**Supplier, date and total all right**", ...providers.map((p) => { const rs = by(p.id); return `**${pct(rs.filter((r) => r.score.core).length, rs.length)}**`; })]);
  for (const [key, label] of FIELD_LABELS) {
    table.push([label, ...providers.map((p) => {
      const scored = by(p.id).filter((r) => r.score.fields[key] !== null);
      return pct(scored.filter((r) => r.score.fields[key]).length, scored.length);
    })]);
  }
  table.push(["Handwritten: all three right", ...providers.map((p) => { const rs = by(p.id).filter((r) => r.handwritten); return rs.length ? `${pct(rs.filter((r) => r.score.core).length, rs.length)} of ${rs.length}` : "—"; })]);
  table.push(["Errors", ...providers.map((p) => String(by(p.id).filter((r) => r.result.error).length))]);
  table.push(["Average time", ...providers.map((p) => { const rs = by(p.id); return `${(rs.reduce((s, r) => s + r.result.ms, 0) / rs.length / 1000).toFixed(1)}s`; })]);
  table.push(["Cost per document (USD)", ...providers.map((p) => {
    const rs = by(p.id);
    if (rs.some((r) => r.result.costUsd === null)) return "set prices to see";
    return (rs.reduce((s, r) => s + (r.result.costUsd ?? 0), 0) / rs.length).toFixed(4);
  })]);

  lines.push(`| ${header.join(" | ")} |`, `| ${header.map(() => "---").join(" | ")} |`, ...table.map((r) => `| ${r.join(" | ")} |`), ``);

  lines.push(`## Misses`, ``, `| Document | Model | Wrong fields |`, `| --- | --- | --- |`);
  for (const r of rows) {
    const wrong = FIELD_LABELS.filter(([k]) => r.score.fields[k] === false).map(([, l]) => l);
    if (wrong.length) lines.push(`| ${r.file} | ${r.provider} | ${r.result.error ? `Error: ${r.result.error}` : wrong.join(", ")} |`);
  }

  await fs.mkdir(DIRS.reports, { recursive: true });
  const out = path.join(DIRS.reports, `scorecard-${stamp}.md`);
  await fs.writeFile(out, lines.join("\n"));
  console.log(`\n${lines.slice(4, 4 + table.length + 2).join("\n")}\n\nFull report: ${out}`);

  if (share) {
    const shareText = buildShareReport(
      rows.map((r) => ({ key: keyOf(r.file), provider: r.provider, model: r.result.model, promptVersion: r.result.promptVersion, extraction: r.result.extraction, flags: r.result.flags, error: r.result.error, answer: r.answer })),
      `${new Date().toISOString().slice(0, 10)} · scorecard run · prompt ${PROMPT_VERSION} · ${docs.length} documents`,
    );
    const shareOut = path.join(DIRS.reports, `share-${stamp}.md`);
    await fs.writeFile(shareOut, shareText);
    console.log(`Share report (no images or file names): ${shareOut}. Attach or paste it into the chat.`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
