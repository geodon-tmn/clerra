/**
 * Share report from what you've already tested in the lab, with no new model calls.
 * For each saved answer key, takes each model's latest reading and lists what it got wrong.
 *
 *   npm run share
 *
 * Then attach or paste reports/share-<date>.md into the chat.
 */
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { DIRS, loadAnswer } from "../lib/store";
import { buildShareReport, type ShareRow } from "../lib/share";
import type { RunResult } from "../lib/extract/run";

if (existsSync(".env")) process.loadEnvFile(".env");

async function main() {
  const answers = existsSync(DIRS.answers) ? (await fs.readdir(DIRS.answers)).filter((f) => f.endsWith(".json")) : [];
  const rows: ShareRow[] = [];
  for (const file of answers.sort()) {
    const key = path.basename(file, ".json");
    const answer = await loadAnswer(key);
    const runDir = path.join(DIRS.runs, key);
    if (!answer || !existsSync(runDir)) continue;
    // Run files are named <timestamp>-<provider>.json, so sorting puts the latest last.
    const runs = (await fs.readdir(runDir)).filter((f) => f.endsWith(".json")).sort();
    const latest = new Map<string, RunResult>();
    for (const f of runs) {
      const run = JSON.parse(await fs.readFile(path.join(runDir, f), "utf8")) as RunResult;
      latest.set(run.provider, run);
    }
    for (const run of latest.values()) {
      rows.push({ key, provider: run.provider, model: run.model, promptVersion: run.promptVersion, extraction: run.extraction, flags: run.flags ?? [], error: run.error, answer });
    }
  }

  if (rows.length === 0) {
    console.error("Nothing to share yet: read some receipts in /lab and press Save as answer key first.");
    process.exit(1);
  }

  const docs = new Set(rows.map((r) => r.key)).size;
  const report = buildShareReport(rows, `${new Date().toISOString().slice(0, 10)} · latest lab reading per model · ${docs} documents`);
  await fs.mkdir(DIRS.reports, { recursive: true });
  const out = path.join(DIRS.reports, `share-${new Date().toISOString().replace(/[:.]/g, "-")}.md`);
  await fs.writeFile(out, report);
  console.log(report);
  console.log(`\nSaved to ${out}. Attach or paste it into the chat.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
