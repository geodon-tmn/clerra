import Papa from "papaparse";

/**
 * Read a supplier list, chart of accounts or tax-code list exported from the
 * business's books (SUP-01, SUP-04, SUP-05). Exports differ between QuickBooks,
 * Zoho and spreadsheets, so the header row is found by name, title rows above it
 * are skipped, and names are kept exactly as written.
 */
export type ImportKind = "suppliers" | "accounts" | "taxCodes";

export type ImportRow = { name: string; type?: string | null; rate?: number | null };
export type ImportResult = { rows: ImportRow[]; duplicates: number; blank: number; columns: string[] };

const NAME_COLUMNS: Record<ImportKind, string[]> = {
  suppliers: ["supplier", "supplier name", "vendor", "vendor name", "display name", "company", "company name", "name"],
  accounts: ["full name", "account", "account name", "name"],
  taxCodes: ["tax code", "tax name", "code", "name"],
};
const TYPE_COLUMNS = ["type", "account type", "detail type"];
/** An account number in its own column; joined to the name the way QuickBooks lists it: "5000-2 Cost of Goods Sold:Food and Beverage Cost". */
const NUMBER_COLUMNS = ["number", "account number", "account #", "account no", "account no.", "acct #", "acct no", "no.", "code", "account code"];
const RATE_COLUMNS = ["rate", "tax rate", "%", "percentage"];

const norm = (s: string) => s.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/\s+/g, " ");

/** Turn "17.5%", "17.5" or "0.175" into 0.175. */
export function parseRate(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const n = Number(String(raw).replace(/[% ]/g, ""));
  if (!Number.isFinite(n)) return null;
  return n > 1 ? Math.round((n / 100) * 10000) / 10000 : n;
}

export function parseImport(text: string, kind: ImportKind): ImportResult {
  const parsed = Papa.parse<string[]>(text.trim(), { skipEmptyLines: "greedy" });
  const grid = parsed.data.map((r) => r.map((c) => (c ?? "").trim()));
  if (grid.length === 0) return { rows: [], duplicates: 0, blank: 0, columns: [] };

  // Find the header row: the first of the top 10 rows with a recognised name column.
  let headerAt = -1;
  let nameCol = -1;
  for (let i = 0; i < Math.min(grid.length, 10) && headerAt < 0; i++) {
    const cells = grid[i].map(norm);
    for (const candidate of NAME_COLUMNS[kind]) {
      const c = cells.indexOf(candidate);
      if (c >= 0) {
        headerAt = i;
        nameCol = c;
        break;
      }
    }
  }

  let body: string[][];
  let typeCol = -1;
  let rateCol = -1;
  let numberCol = -1;
  let columns: string[] = [];
  if (headerAt >= 0) {
    const header = grid[headerAt].map(norm);
    columns = grid[headerAt];
    typeCol = header.findIndex((h) => TYPE_COLUMNS.includes(h));
    rateCol = header.findIndex((h) => RATE_COLUMNS.includes(h));
    if (kind === "accounts") numberCol = header.findIndex((h, i) => i !== nameCol && NUMBER_COLUMNS.includes(h));
    body = grid.slice(headerAt + 1);
  } else {
    // No recognised header: a plain list, one name per line in the first column.
    nameCol = 0;
    body = grid;
    if (kind === "taxCodes" && grid.every((r) => r.length >= 2)) rateCol = 1;
  }

  const seen = new Set<string>();
  const rows: ImportRow[] = [];
  let duplicates = 0;
  let blank = 0;
  for (const r of body) {
    let name = (r[nameCol] ?? "").trim();
    const number = numberCol >= 0 ? (r[numberCol] ?? "").trim() : "";
    if (name && number && !name.startsWith(number)) name = `${number} ${name}`;
    if (!name || /^total\b/i.test(name)) {
      blank++;
      continue;
    }
    if (seen.has(name)) {
      duplicates++;
      continue;
    }
    seen.add(name);
    rows.push({
      name,
      ...(kind === "accounts" ? { type: typeCol >= 0 ? r[typeCol] || null : null } : {}),
      ...(kind === "taxCodes" ? { rate: rateCol >= 0 ? parseRate(r[rateCol]) : parseRate(name.match(/(\d+(?:\.\d+)?)\s*%/)?.[1]) } : {}),
    });
  }
  return { rows, duplicates, blank, columns };
}
