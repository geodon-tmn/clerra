/**
 * Export files for the business's books (EXP-01 to EXP-04). Starts with QuickBooks Online's
 * "Import bills" CSV, plus a plain CSV ledger that any system or a bookkeeper can use.
 *
 * QuickBooks Online imports bills from a CSV with one row per line item and these required
 * columns: Bill no., Supplier, Bill Date, Due Date, Account, Line Amount, Line Tax Code. Each row
 * repeats the bill number, supplier and date. Amounts here are VAT-exclusive (choose "Exclusive of
 * tax" when importing) and dates are DD/MM/YYYY (choose that date format when importing).
 */
import { SETTINGS } from "./settings";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Database } from "@/db";
import { documents, exportsLog, type User } from "@/db/schema";
import { audit } from "./audit";
import { listImported } from "./clients";
import { customFieldsOf, entryStatus, listEntries, type Entry } from "./documents";
import { isSplit, type CustomField } from "./custom-fields";
import { inPeriod, type Period } from "./months";

export type ExportLine = {
  /** This line's custom field values, in the bill's field order (ADM-09). */
  custom?: (string | null)[];
  description: string;
  amount: number | null;
  taxCode: string | null;
  taxAmount: number | null;
  /** What a person would say ("3 packs lettuce"); used as the line description when there is one. */
  plain?: string | null;
  /** The line's own account when it differs from the bill's. */
  account?: string | null;
};
type Booked = { custom: (string | null)[]; description: string; printed: string; account: string | null; amount: number; taxCode: string; taxAmount: number };
export type ExportBill = {
  id: string;
  supplier: string | null;
  billNo: string | null;
  /** ISO date, or null when the receipt has none. */
  date: string | null;
  /** When it was sent, ISO, used as the date when the receipt shows none. */
  sentAt: string;
  noDate: boolean;
  category: string | null;
  currency: string;
  subtotal: number | null;
  vat: number | null;
  total: number | null;
  paymentStatus: "paid" | "unpaid" | null;
  fileName: string;
  lines: ExportLine[];
  /** Other charges after VAT (deposit, discount, delivery, rounding): their own lines, without VAT. */
  adjustments?: { description: string; amount: number }[];
  /** The business's custom fields with this bill's values, in the business's order (ADM-08). */
  custom?: { label: string; value: string | null }[];
  /** Whether the lines carry their own values, field by field (a receipt split across units, ADM-09). */
  split?: boolean[];
};
export type TaxNames = { standard: string; zero: string; other: string };
export type ExportRow = { custom: (string | null)[]; split: boolean; labels: string[]; billNo: string; supplier: string; date: string; dueDate: string; account: string; description: string; printed: string; amount: number; taxCode: string; taxAmount: number; currency: string; memo: string; billId: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const close = (a: number, b: number) => Math.abs(a - b) <= SETTINGS.lineTolerance + 1e-9;
/** ISO date → DD/MM/YYYY, as Barbados-facing exports use. */
export const ddmmyyyy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const barbadosDay = (isoInstant: string) => new Date(isoInstant).toLocaleDateString("en-CA", { timeZone: "America/Barbados" });

/** The business's own tax code names when they have them (SUP-05), else plain ones. */
export function taxNames(codes: { name: string; rate: number | null }[]): TaxNames {
  const std = codes.find((c) => c.rate !== null && Math.abs(c.rate - SETTINGS.vatRate) < 1e-6) ?? codes.find((c) => /17\.?5/.test(c.name));
  const zero =
    codes.find((c) => c.rate === 0 && /zero|0%|exempt|no vat/i.test(c.name)) ?? codes.find((c) => c.rate === 0) ?? codes.find((c) => /zero|exempt|no vat/i.test(c.name));
  return { standard: std?.name ?? "VAT 17.5%", zero: zero?.name ?? "Zero-rated", other: "Other" };
}

/** A short, stable bill number for a bill that shows none, so QuickBooks can still import it. */
export const standInBillNo = (id: string) => `CLR-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

/**
 * The lines to book for a bill, VAT-exclusive. Lines that add up to the subtotal are used as they
 * are; lines that add up to the total are VAT-inclusive, so their VAT is taken out; otherwise (no
 * lines, or they don't add up) the bill goes in as one line for its subtotal.
 */
export function bookableLines(b: ExportBill, tax: TaxNames): Booked[] {
  const extras = (b.adjustments ?? []).filter((a) => a.amount !== 0).map((a) => ({ custom: billValues(b), description: a.description, printed: a.description, account: null, amount: r2(a.amount), taxCode: tax.zero, taxAmount: 0 }));
  return [...goodsLines(b, tax), ...extras];
}

/** The bill's own values for lines that don't carry theirs: none for a field the bill is split on. */
const billValues = (b: ExportBill) => (b.custom ?? []).map((c, i) => (b.split?.[i] ? null : c.value));
const lineValues = (b: ExportBill, l: ExportLine) => (b.custom ?? []).map((c, i) => (b.split?.[i] ? (l.custom?.[i] ?? null) : c.value));

const say = (l: ExportLine) => (l.plain?.trim() ? l.plain.trim() : l.description);

function goodsLines(b: ExportBill, tax: TaxNames): Booked[] {
  const adj = r2((b.adjustments ?? []).reduce((t, a) => t + a.amount, 0));
  const goodsTotal = b.total === null ? null : r2(b.total - adj);
  const code = (c: string | null, taxAmount: number) => (c === "VAT_17_5" ? tax.standard : c === "NO_VAT" ? tax.zero : c === "OTHER" ? tax.other : taxAmount > 0 ? tax.standard : tax.zero);
  const vat = b.vat ?? 0;
  const subtotal = b.subtotal ?? (goodsTotal !== null ? r2(goodsTotal - vat) : null);
  const lines = b.lines.filter((l) => l.amount !== null);
  const sum = r2(lines.reduce((t, l) => t + (l.amount ?? 0), 0));
  if (lines.length && subtotal !== null && close(sum, subtotal)) {
    return lines.map((l) => {
      const t = l.taxAmount ?? (l.taxCode === "VAT_17_5" ? r2((l.amount ?? 0) * SETTINGS.vatRate) : 0);
      return { custom: lineValues(b, l), description: say(l), printed: l.description, account: l.account ?? null, amount: r2(l.amount ?? 0), taxCode: code(l.taxCode, t), taxAmount: r2(t) };
    });
  }
  if (lines.length && goodsTotal !== null && close(sum, goodsTotal) && vat > 0) {
    return lines.map((l) => {
      const gross = l.amount ?? 0;
      const t = l.taxCode === "VAT_17_5" ? r2(l.taxAmount ?? (gross * SETTINGS.vatRate) / (1 + SETTINGS.vatRate)) : l.taxCode === null ? 0 : r2(l.taxAmount ?? 0);
      return { custom: lineValues(b, l), description: say(l), printed: l.description, account: l.account ?? null, amount: r2(gross - t), taxCode: code(l.taxCode, t), taxAmount: t };
    });
  }
  const desc = lines.length ? lines.map(say).filter(Boolean).slice(0, 5).join("; ") : "Purchases as per bill";
  return [{ custom: billValues(b), description: desc.slice(0, 300), printed: lines.map((l) => l.description).join("; ").slice(0, 300), account: null, amount: r2(subtotal ?? 0), taxCode: vat > 0 ? tax.standard : tax.zero, taxAmount: r2(vat) }];
}

/** One row per line, every row carrying its bill's number, supplier, date and account. */
export function exportRows(bills: ExportBill[], tax: TaxNames): ExportRow[] {
  return bills.flatMap((b) => {
    const iso = b.date ?? barbadosDay(b.sentAt);
    const memo = [...(b.custom ?? []).filter((c) => c.value).map((c) => `${c.label}: ${c.value}`), `Clerra: ${b.fileName}`, !b.date ? (b.noDate ? "No date on the receipt; date sent used" : "Date missing; date sent used") : "", !b.billNo ? "No bill number on the receipt" : ""]
      .filter(Boolean)
      .join(". ");
    return bookableLines(b, tax).map((l) => ({
      custom: l.custom,
      split: (b.split ?? []).some(Boolean),
      labels: (b.custom ?? []).map((c) => c.label),
      billNo: b.billNo ?? standInBillNo(b.id),
      supplier: b.supplier ?? "Unknown supplier",
      date: ddmmyyyy(iso),
      dueDate: ddmmyyyy(iso),
      account: l.account ?? b.category ?? "Uncategorised Expense",
      description: l.description,
      printed: l.printed,
      amount: l.amount,
      taxCode: l.taxCode,
      taxAmount: l.taxAmount,
      currency: b.currency,
      memo,
      billId: b.id,
    }));
  });
}

const cell = (v: string | number) => {
  const s = typeof v === "number" ? v.toFixed(2) : v;
  // Quote when needed; stop spreadsheet formulas (a value starting with = + - @) from running.
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v !== "number" ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const toCsv = (head: string[], rows: (string | number)[][]) => "\uFEFF" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

export type ExportFormat = "qbo" | "ledger";
export const FORMATS: Record<ExportFormat, { name: string; note: string }> = {
  qbo: { name: "QuickBooks Online (bills CSV)", note: "Import in QuickBooks Online: Settings ⚙ → Import data → Bills." },
  ledger: { name: "CSV ledger (any system)", note: "Every bill line with all its details, for any accounting system or your bookkeeper." },
};

/** The file contents for a format. */
export function buildExport(format: ExportFormat, bills: ExportBill[], tax: TaxNames) {
  const rows = exportRows(bills, tax);
  if (format === "qbo") {
    const csv = toCsv(
      ["Bill No", "Supplier", "Bill Date", "Due Date", "Account", "Line Description", "Line Amount", "Line Tax Code", "Line Tax Amount", "Memo", "Currency"],
      rows.map((r) => [r.billNo, r.supplier, r.date, r.dueDate, r.account, r.split ? `${r.custom.map((v, i) => (v ? `${r.labels[i]} ${v}: ` : "")).join("")}${r.description}` : r.description, r.amount, r.taxCode, r.taxAmount, r.memo, r.currency]),
    );
    return { csv, rows };
  }
  const byId = new Map(bills.map((b) => [b.id, b]));
  // A column for each custom field (e.g. Unit), after the supplier (ADM-08).
  const labels = (bills.find((b) => b.custom?.length)?.custom ?? []).map((c) => c.label);
  const csv = toCsv(
    ["Bill no.", "Supplier", ...labels, "Bill date", "Due date", "Account", "Description", "As printed", "Amount (excl. VAT)", "VAT code", "VAT", "Line total", "Bill subtotal", "Bill VAT", "Bill total", "Currency", "Paid", "Memo", "Clerra ID"],
    rows.map((r) => {
      const b = byId.get(r.billId)!;
      return [r.billNo, r.supplier, ...labels.map((_, i) => r.custom[i] ?? ""), r.date, r.dueDate, r.account, r.description, r.printed, r.amount, r.taxCode, r.taxAmount, r2(r.amount + r.taxAmount), b.subtotal ?? "", b.vat ?? "", b.total ?? "", r.currency, b.paymentStatus === "paid" ? "Yes" : b.paymentStatus === "unpaid" ? "No" : "", r.memo, r.billId];
    }),
  );
  return { csv, rows };
}

/* ---------- Choosing and recording exports (EXP-04) ---------- */

const monthOf = (e: Entry) => (e.docDate ?? e.createdAt.toLocaleDateString("en-CA", { timeZone: "America/Barbados" })).slice(0, 7);
const num = (v: string | null) => (v === null ? null : Number(v));

export function toExportBill(e: Entry, fields: CustomField[] = []): ExportBill {
  return {
    custom: fields.map((f) => ({ label: f.label, value: (e.custom ?? {})[f.key] ?? null })),
    split: fields.map((f) => isSplit(e.lines, f.key)),
    id: e.id,
    supplier: e.supplierName,
    billNo: e.billNo,
    date: e.docDate,
    sentAt: e.createdAt.toISOString(),
    noDate: e.noDate,
    category: e.category,
    currency: e.currency ?? "BBD",
    subtotal: num(e.subtotal),
    vat: num(e.vat),
    total: num(e.total),
    paymentStatus: e.paymentStatus === "paid" || e.paymentStatus === "unpaid" ? e.paymentStatus : null,
    fileName: e.fileName,
    adjustments: e.adjustments.map((a) => ({ description: a.description, amount: a.amount })),
    lines: e.lines.map((l) => ({ custom: fields.map((f) => l.custom?.[f.key] ?? null), description: l.description, plain: l.plain, account: l.account, amount: l.amount, taxCode: l.taxCode, taxAmount: l.taxAmount })),
  };
}

/**
 * What an export for a period would hold: entries that are ready (and, unless only new ones are
 * wanted, ones exported before). Entries needing attention or still being read are left out and
 * counted, so the business can fix them first.
 */
export async function planExport(db: Database, user: User, clientId: string, opts: { period: Period; onlyNew: boolean }) {
  const [entries, lists, fields] = await Promise.all([listEntries(db, user, clientId), listImported(db, user, clientId), customFieldsOf(db, clientId)]);
  const inP = entries.filter((e) => inPeriod(monthOf(e), opts.period));
  const label = (e: Entry) => entryStatus(e).label;
  const chosen = inP.filter((e) => label(e) === "Ready" || (!opts.onlyNew && label(e) === "Exported"));
  const known = new Set(lists.accounts.map((a) => a.fullName.toLowerCase()));
  const missingAccounts = known.size
    ? [...new Set(chosen.flatMap((e) => [e.category ?? "Uncategorised Expense", ...e.lines.map((l) => l.account).filter((x): x is string => !!x)]).filter((c) => !known.has(c.toLowerCase())))]
    : [];
  return {
    bills: chosen.map((e) => toExportBill(e, fields)),
    tax: taxNames(lists.taxCodes.map((t) => ({ name: t.name, rate: t.rate === null ? null : Number(t.rate) }))),
    counts: {
      ready: inP.filter((e) => label(e) === "Ready").length,
      exported: inP.filter((e) => label(e) === "Exported").length,
      attention: inP.filter((e) => label(e) === "Needs attention" || label(e) === "Couldn't read").length,
      processing: inP.filter((e) => label(e) === "Processing").length,
    },
    missingAccounts,
    differentCurrency: chosen.filter((e) => (e.currency ?? "BBD") !== "BBD").length,
  };
}

/** Mark the documents as exported and keep a record of the file. */
export async function recordExport(
  db: Database,
  user: User,
  clientId: string,
  x: { format: ExportFormat; period: string; fileName: string; bills: ExportBill[]; rows: ExportRow[] },
) {
  const ids = x.bills.map((b) => b.id);
  const now = new Date();
  if (ids.length) await db.update(documents).set({ exportedAt: now }).where(and(eq(documents.clientId, clientId), inArray(documents.id, ids)));
  const total = r2(x.bills.reduce((t, b) => t + (b.currency === "BBD" ? (b.total ?? 0) : 0), 0));
  const [rec] = await db
    .insert(exportsLog)
    .values({ clientId, userId: user.id, format: x.format, period: x.period, documentIds: ids, billCount: ids.length, lineCount: x.rows.length, total: total.toFixed(2), fileName: x.fileName })
    .returning();
  await audit(db, { userId: user.id, clientId, objectType: "export", objectId: rec.id, action: "export", newValue: { format: x.format, period: x.period, bills: ids.length } });
  return rec;
}

export async function listExports(db: Database, clientId: string, limit = 20) {
  return db.select().from(exportsLog).where(eq(exportsLog.clientId, clientId)).orderBy(desc(exportsLog.createdAt)).limit(limit);
}

/** A safe file name, e.g. Clerra-QuickBooks-bills-Bay-Street-Kitchen-November-2026.csv */
export function exportFileName(format: ExportFormat, business: string, period: string) {
  const clean = (s: string) => s.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `Clerra-${format === "qbo" ? "QuickBooks-bills" : "ledger"}-${clean(business)}-${clean(period)}.csv`;
}

/**
 * Totals by a custom field's value (ADM-08, ADM-09): each bill's bookable lines, with their own
 * VAT, go to the value on that line, so a receipt split across units lands in each unit.
 */
export function totalsByField(bills: ExportBill[], tax: TaxNames, index: number) {
  const out = new Map<string, { bills: Set<string>; subtotal: number; vat: number; total: number }>();
  for (const b of bills) {
    for (const l of bookableLines(b, tax)) {
      const k = l.custom[index] ?? "";
      const g = out.get(k) ?? { bills: new Set<string>(), subtotal: 0, vat: 0, total: 0 };
      g.bills.add(b.id);
      g.subtotal = r2(g.subtotal + l.amount);
      g.vat = r2(g.vat + l.taxAmount);
      g.total = r2(g.total + l.amount + l.taxAmount);
      out.set(k, g);
    }
  }
  return out;
}
