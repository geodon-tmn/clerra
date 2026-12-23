/**
 * Accounts exactly as the business's books name them (EXP-05). QuickBooks rejects an import whose
 * Account doesn't match an account in the chart character for character, e.g.
 * "5000-2 Cost of Goods Sold:Food and Beverage Cost". So every account Clerra puts on a bill or
 * line is one of the business's own chart names:
 *  1. the model is given the chart and asked to choose from it;
 *  2. whatever it returns is matched to the chart (ignoring account numbers, the parent path, case
 *     and small differences);
 *  3. the account the business has used for a supplier before is used for that supplier's bills;
 *  4. anything that still isn't in the chart is marked so it shows in red before export.
 */
import type { Extraction } from "./schema";

/** "5000-2 Cost of Goods Sold:Food and Beverage Cost" → "cost of goods sold:food and beverage cost". */
const withoutNumber = (s: string) => s.trim().replace(/^[\d][\d.\-/]*\s+/, "").toLowerCase().replace(/\s+/g, " ");
const leaf = (s: string) => withoutNumber(s).split(":").pop()!.trim();

/** The chart's own name for an account, or null when nothing in the chart is close enough. */
export function chartName(name: string | null | undefined, chart: string[]): string | null {
  if (!name?.trim() || !chart.length) return null;
  const exact = chart.find((c) => c === name.trim());
  if (exact) return exact;
  const n = withoutNumber(name);
  const l = leaf(name);
  const same = chart.find((c) => c.trim().toLowerCase() === name.trim().toLowerCase() || withoutNumber(c) === n);
  if (same) return same;
  // The model often gives just the last part ("Food and Beverage Cost").
  const byLeaf = chart.filter((c) => leaf(c) === l);
  if (byLeaf.length === 1) return byLeaf[0];
  // Otherwise only a near-identical name (a typo or two, plural vs singular), and only when no
  // other account is about as close: a wrong account is worse than one left for a person to pick.
  const scored = chart.map((c) => ({ name: c, score: Math.max(closeness(l, leaf(c)), closeness(n, withoutNumber(c))) })).sort((a, b) => b.score - a.score);
  const [best, next] = scored;
  if (!best || best.score < 0.88) return null;
  if (next && best.score - next.score < 0.05) return null;
  return best.name;
}

/** How alike two account names are: by spelling, and by their words (all of them, not some). */
function closeness(a: string, b: string) {
  if (!a || !b) return 0;
  const edit = 1 - levenshtein(a, b) / Math.max(a.length, b.length);
  const stem = (w: string) => (w.length > 4 ? w.replace(/ies$/, "y").replace(/([^s])s$/, "$1") : w); // supplies = supply, bills = bill
  const wa = new Set(a.split(/[\s:&,/-]+/).filter((w) => w && w !== "and").map(stem));
  const wb = new Set(b.split(/[\s:&,/-]+/).filter((w) => w && w !== "and").map(stem));
  const shared = [...wa].filter((w) => wb.has(w)).length;
  const words = shared / Math.max(wa.size, wb.size);
  return Math.max(edit, words);
}

function levenshtein(a: string, b: string) {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = t;
    }
  }
  return prev[b.length];
}

/** The account a supplier's earlier bills were confirmed under: the most used, if used at least twice. */
export function learnedAccount(used: string[]): string | null {
  const counts = new Map<string, number>();
  for (const a of used) counts.set(a, (counts.get(a) ?? 0) + 1);
  const [top, second] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (!top || top[1] < 2 || (second && second[1] === top[1])) return null;
  return top[0];
}

/**
 * Put the business's own account names on a reading. Without a chart the reading is unchanged.
 * A category the business confirmed (confidence 1) that's in the chart is kept.
 */
export function applyAccounts(e: Extraction, chart: string[], supplierAccount: string | null): Extraction {
  if (!chart.length) return e;
  const current = e.suggested_category;
  const mapped = chartName(current.value, chart);
  let category = current;
  let status: NonNullable<Extraction["account_status"]>;
  if (current.confidence === 1 && mapped) {
    category = { value: mapped, confidence: 1 };
    status = "matched";
  } else if (supplierAccount && chart.includes(supplierAccount)) {
    category = { value: supplierAccount, confidence: Math.max(current.confidence, 0.9) };
    status = "learned";
  } else if (mapped) {
    category = { value: mapped, confidence: current.confidence };
    status = "matched";
  } else {
    status = "unmatched";
  }
  const lines = e.lines.map((l) => {
    const a = chartName(l.account, chart);
    return { ...l, account: a && a !== category.value ? a : null };
  });
  return { ...e, suggested_category: category, lines, account_status: status };
}

/**
 * A plain description of a line a person can scan: "3 packs lettuce" rather than
 * "3 ea @ $15 for pack lettuce". Uses the model's own when it gives one.
 */
export function plainLine(l: { description: string; quantity: number | null; unit: string | null; plain?: string | null }): string {
  if (l.plain?.trim()) return l.plain.trim();
  let d = l.description
    .replace(/^[A-Z]?\d{3,}[A-Z\d-]*\s+/, "") // a leading product code
    .replace(/,?\s*(qty\s*)?\d+(\.\d+)?\s*(ea|x|@)\s*@?\s*\$?\d+(\.\d+)?/gi, "") // "3 ea @ $15"
    .replace(/\s*@\s*\$?\d+(\.\d+)?/g, "")
    .replace(/\s*\((empties|deposit)[^)]*\)/gi, "")
    .replace(/\s+(for|per)\s+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!d) d = l.description.trim();
  if (/^[A-Z0-9 .,'&/-]+$/.test(d) && /[A-Z]{3}/.test(d)) d = d.toLowerCase(); // shouting till text
  const q = l.quantity ?? 0;
  const saysQuantity = new RegExp(`(^|\\s)${q}\\s*(${(l.unit ?? "x").replace(/[^a-z]/gi, "")}|x\\b|\\b)`, "i").test(d);
  if (l.quantity && l.quantity !== 1 && !saysQuantity) {
    const unit = l.unit && !/^(ea|each|x|pc|pcs|unit)$/i.test(l.unit) ? l.unit : "";
    // Don't say the unit twice ("3 packs pack lettuce"), and count containers in the plural.
    const u = unit.toLowerCase().replace(/s$/, "");
    if (u && new RegExp(`^${u}s?\\b`, "i").test(d)) d = d.replace(new RegExp(`^${u}s?\\s*`, "i"), "");
    let lead = unit ? `${unit} ` : "";
    if (!unit) {
      const m = /^(pack|bag|box|case|bottle|can|tin|bunch|tray|carton|crate|jar|roll|sack|keg)\b\s*/i.exec(d);
      if (m) { lead = `${m[1].toLowerCase()}s `; d = d.slice(m[0].length); }
    }
    d = `${Number.isInteger(l.quantity) ? l.quantity : l.quantity.toFixed(2)} ${lead}${d}`;
  }
  return d.charAt(0).toUpperCase() + d.slice(1);
}
