import type { Provider } from "./providers/types";
import type { PreparedFile, Message } from "./providers/types";
import { SYSTEM_PROMPT, USER_PROMPT, SHEET_PROMPT, RETRY_PROMPT, PROMPT_VERSION } from "./prompt";
import { isTextFile } from "./providers/types";
import { parseExtraction } from "./parse";
import { runChecks, type Flag } from "./checks";
import { explainGap } from "./adjustments";
import { inferVat, type Inference } from "./infer";
import { costUsd } from "./providers/price";
import type { Extraction } from "./schema";
import { lessonsNote, type Lesson } from "./lessons";

export type RunResult = {
  provider: string;
  model: string;
  promptVersion: string;
  ms: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  attempts: number;
  /** Every raw model response, kept for tracing (EXT-05). */
  raw: string[];
  extraction: Extraction | null;
  /** Values worked out by code rather than read from the document. */
  inferred: Inference[];
  error: string | null;
  flags: Flag[];
};

/**
 * From a model's parsed reply to the final extraction: VAT and subtotal worked out where missing,
 * then the checks. Used for new readings and to re-check saved ones without calling the model.
 */
export function finishExtraction(parsed: Extraction, today: Date = new Date()): { extraction: Extraction; inferred: Inference[]; flags: Flag[] } {
  const { extraction: vatDone, inferred } = inferVat(parsed);
  // A gap between subtotal + VAT and the total that the document explains (an empties deposit,
  // discount, delivery, rounding) becomes an "other charge" rather than a mismatch (LIN-07).
  const gap = explainGap(vatDone);
  const extraction = gap ? { ...vatDone, adjustments: [gap] } : vatDone;
  if (gap) inferred.push({ field: "adjustments", message: `${gap.description} of ${gap.amount.toFixed(2)} makes up the difference between subtotal + VAT and the total.` });
  const flags: Flag[] = [
    ...inferred.map((i): Flag => ({ code: "VAT_INFERRED", field: i.field, message: i.message })),
    // A worked-out value already has its own note; don't also call it "read with low confidence".
    ...runChecks(extraction, today).filter((f) => !(f.code === "LOW_CONFIDENCE" && inferred.some((i) => i.field === f.field))),
  ];
  return { extraction, inferred, flags };
}

/** Run one document through one model, retrying once on invalid output (EXT-03). */
/** The business's chart, so the model names accounts exactly as their books do (EXP-05). */
export function chartNote(accounts: string[] | undefined) {
  if (!accounts?.length) return "";
  return `\n\nThis business's chart of accounts is below. For suggested_category, and for a line's account when it belongs to a different account than the bill, use one of these names exactly as written (including any number). If none fits, use the closest.\n${accounts.slice(0, 400).map((a) => `- ${a}`).join("\n")}`;
}

export async function runExtraction(provider: Provider, file: PreparedFile, today: Date = new Date(), context: { accounts?: string[]; lessons?: Lesson[] } = {}): Promise<RunResult> {
  const started = Date.now();
  const turns: Message[] = [{ role: "user", text: (isTextFile(file) ? SHEET_PROMPT : USER_PROMPT) + chartNote(context.accounts) + lessonsNote(context.lessons ?? []) }];
  const raw: string[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let extraction: Extraction | null = null;
  let inferred: Inference[] = [];
  let flags: Flag[] = [];
  let error: string | null = null;
  let attempts = 0;

  for (attempts = 1; attempts <= 2; attempts++) {
    try {
      const res = await provider.call(file, SYSTEM_PROMPT, turns);
      raw.push(res.text);
      inputTokens += res.inputTokens;
      outputTokens += res.outputTokens;
      const parsed = parseExtraction(res.text);
      if (parsed.ok) {
        ({ extraction, inferred, flags } = finishExtraction(parsed.data, today));
        error = null;
        break;
      }
      if (res.cutOff) {
        error = "The reply was too long and was cut off before it finished.";
        break;
      }
      error = parsed.error;
      turns.push({ role: "assistant", text: res.text }, { role: "user", text: RETRY_PROMPT(parsed.error) });
    } catch (e) {
      error = `API error: ${(e as Error).message}`;
      break;
    }
  }

  return {
    provider: provider.id,
    model: provider.model,
    promptVersion: PROMPT_VERSION,
    ms: Date.now() - started,
    inputTokens,
    outputTokens,
    costUsd: costUsd(provider.price, inputTokens, outputTokens),
    attempts: Math.min(attempts, 2),
    raw,
    extraction,
    error,
    inferred,
    flags: extraction ? flags : [],
  };
}
