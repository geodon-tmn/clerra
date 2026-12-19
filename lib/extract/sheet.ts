import Papa from "papaparse";

/** Spreadsheet invoices accepted on upload (CAP-07). Old .xls files need saving as .xlsx first. */
export const SHEET_TYPES: Record<string, string> = {
  ".csv": "text/csv",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const MAX_ROWS = 1000;
const MAX_CHARS = 150_000;

const cell = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[]; hyperlink?: string };
    if (o.result !== undefined) return cell(o.result); // formula: use its value
    if (Array.isArray(o.richText)) return o.richText.map((r) => r.text).join("");
    if (o.text !== undefined) return cell(o.text);
    return "";
  }
  return String(v);
};

const csvLine = (cells: string[]) => Papa.unparse([cells], { newline: "" });

/**
 * Turn a CSV or Excel invoice into plain text for the model: one line per row, cells separated
 * by commas, each sheet headed by its name. Empty rows are dropped.
 */
export async function sheetToText(name: string, bytes: Buffer): Promise<string> {
  const ext = name.toLowerCase().slice(name.lastIndexOf("."));
  const sheets: { name: string; rows: string[][] }[] = [];
  if (ext === ".csv") {
    const text = bytes.toString("utf8").replace(/^\uFEFF/, "");
    const parsed = Papa.parse<string[]>(text, { skipEmptyLines: true });
    sheets.push({ name, rows: parsed.data.map((r) => r.map((c) => String(c ?? ""))) });
  } else if (ext === ".xlsx") {
    const { default: ExcelJS } = await import("exceljs");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);
    wb.eachSheet((ws) => {
      const rows: string[][] = [];
      ws.eachRow({ includeEmpty: false }, (row) => {
        const values = (row.values as unknown[]).slice(1).map(cell);
        if (values.some((v) => v.trim() !== "")) rows.push(values);
      });
      if (rows.length) sheets.push({ name: ws.name, rows });
    });
  } else {
    throw new Error(`Not a spreadsheet: ${name}`);
  }
  const lines: string[] = [];
  let count = 0;
  for (const s of sheets) {
    if (sheets.length > 1) lines.push(`# Sheet: ${s.name}`);
    for (const r of s.rows) {
      if (++count > MAX_ROWS) break;
      lines.push(csvLine(r.map((c) => c.trim())));
    }
  }
  const text = lines.join("\n");
  if (!text.trim()) throw new Error("The spreadsheet is empty.");
  return text.length > MAX_CHARS ? text.slice(0, MAX_CHARS) : text;
}
