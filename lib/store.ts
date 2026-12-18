import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { Answer } from "./extract/schema";
import type { RunResult } from "./extract/run";

/**
 * File-based storage for the extraction lab. Later milestones move this to
 * PostgreSQL and Object Storage. Real receipts and answers stay out of git.
 */
const ROOT = process.env.CLERRA_DATA_DIR ?? process.cwd();
export const DIRS = {
  receipts: path.join(ROOT, "test-data", "receipts"),
  answers: path.join(ROOT, "test-data", "answers"),
  uploads: path.join(ROOT, "data", "uploads"),
  runs: path.join(ROOT, "data", "runs"),
  reports: path.join(ROOT, "reports"),
};

export const extOf = (name: string) => path.extname(name).toLowerCase();
export const keyOf = (fileName: string) => path.basename(fileName, path.extname(fileName));

/** A stable key for a file's contents, so the same receipt always maps to one answer (VAL-01 groundwork). */
export const contentKey = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex").slice(0, 16);

async function ensure(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

/** Keep the original upload unchanged (CAP-05, AUD-02). */
export async function saveUpload(key: string, fileName: string, bytes: Buffer) {
  await ensure(DIRS.uploads);
  const file = path.join(DIRS.uploads, `${key}${extOf(fileName)}`);
  await fs.writeFile(file, bytes, { flag: "w" });
  return file;
}

export async function saveRun(key: string, run: RunResult & { fileName: string }) {
  const dir = path.join(DIRS.runs, key);
  await ensure(dir);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  await fs.writeFile(path.join(dir, `${stamp}-${run.provider}.json`), JSON.stringify(run, null, 2));
}

export async function loadAnswer(key: string): Promise<Answer | null> {
  try {
    const text = await fs.readFile(path.join(DIRS.answers, `${key}.json`), "utf8");
    const parsed = Answer.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Save a corrected answer and copy the upload into the test set, if it isn't there yet. */
export async function saveAnswer(key: string, fileName: string, answer: Answer) {
  await ensure(DIRS.answers);
  await ensure(DIRS.receipts);
  await fs.writeFile(path.join(DIRS.answers, `${key}.json`), JSON.stringify(answer, null, 2));
  const target = path.join(DIRS.receipts, `${key}${extOf(fileName)}`);
  const existing = await listReceipts();
  if (!existing.some((f) => keyOf(f) === key)) {
    await fs.copyFile(path.join(DIRS.uploads, `${key}${extOf(fileName)}`), target).catch(() => undefined);
  }
}

/** Receipt files in the test set, by file name. */
export async function listReceipts(): Promise<string[]> {
  try {
    const all = await fs.readdir(DIRS.receipts);
    return all.filter((f) => !f.startsWith(".")).sort();
  } catch {
    return [];
  }
}
