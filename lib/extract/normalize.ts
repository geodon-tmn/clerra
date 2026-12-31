/**
 * Accept the reasonable ways a model writes its answer (EXT-03), before the strict schema check.
 *
 * A reading is only thrown away when it really can't be used. Before, a correct answer failed if
 * the model wrote a date as 18/12/2026, an amount as "$1,234.50", a tax code as "17.5%", a field as
 * a bare value, or left one out. Each of those is turned into the exact shape here. Anything that
 * can't be understood becomes "not found" (null, confidence 0), which the checks then flag, rather
 * than losing the whole receipt.
 */

import { adjustmentKind } from "./adjustments";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** "1,234.50", "$12", "BBD 12.00", "(5.00)", 12 → a number, or null. */
export function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (!s) return null;
  const negative = /^\(.*\)$/.test(s) || /^-/.test(s.replace(/^[^\d(-]+/, ""));
  s = s.replace(/[()]/g, "").replace(/[A-Za-z$€£\s]/g, "").replace(/^-/, "");
  // "1.234,50" (comma decimals) → 1234.50; "1,234.50" → 1234.50
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else s = s.replace(/,/g, "");
  if (!/^\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? (negative ? -n : n) : null;
}

const pad = (n: number) => String(n).padStart(2, "0");
const validDay = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const monthOf = (name: string): number | undefined => MONTHS[name.slice(0, 3).toLowerCase()];

/**
 * A date in any common form → YYYY-MM-DD, or null. Day-first, as in Barbados: 05/12/2026 is
 * 5 December. Two-digit years are 20xx.
 */
export function toIsoDate(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); // ISO, with or without a time
  if (m) return validDay(+m[1], +m[2], +m[3]) ? `${m[1]}-${pad(+m[2])}-${pad(+m[3])}` : null;
  m = s.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (m) return validDay(+m[1], +m[2], +m[3]) ? `${m[1]}-${pad(+m[2])}-${pad(+m[3])}` : null;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s.*)?$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    let d = +m[1], mo = +m[2];
    if (mo > 12 && d <= 12) [d, mo] = [mo, d]; // clearly month-first, like 12/18/2026
    return validDay(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  m = s.match(/^(\d{1,2})[\s-]*([A-Za-z]{3,9})[\s,-]*(\d{2}|\d{4})$/); // 18 Dec 2026
  if (m) {
    const mo = monthOf(m[2]);
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return mo && validDay(y, mo, +m[1]) ? `${y}-${pad(mo)}-${pad(+m[1])}` : null;
  }
  m = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/); // Dec 18, 2026
  if (m) {
    const mo = monthOf(m[1]);
    return mo && validDay(+m[3], mo, +m[2]) ? `${m[3]}-${pad(mo)}-${pad(+m[2])}` : null;
  }
  return null;
}

function toConfidence(v: unknown, fallback: number): number {
  const n = toNumber(v);
  if (n === null) return fallback;
  const c = n > 1 && n <= 100 ? n / 100 : n;
  return Math.min(1, Math.max(0, c));
}

function toBool(v: unknown, fallback: boolean): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return /^(true|yes|y|1)$/i.test(v.trim()) ? true : /^(false|no|n|0)$/i.test(v.trim()) ? false : fallback;
  return fallback;
}

const str = (v: unknown): string | null => {
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "number") return String(v);
  return null;
};

/**
 * A {value, confidence} field from whatever the model wrote: the object, a bare value, or
 * nothing. A bare value gets confidence 0.7, so it isn't treated as certain. Something written
 * but not understood (like "n/a" for a total) counts as not found, with confidence 0.
 */
function field<T>(v: unknown, convert: (x: unknown) => T | null) {
  const wrapped = isObj(v) && "value" in v;
  const raw = wrapped ? (v as Obj).value : v;
  const empty = raw === null || raw === undefined || raw === "";
  const value = empty ? null : convert(raw);
  if (value === null) return { value: null, confidence: empty && wrapped ? toConfidence((v as Obj).confidence, 0) : 0 };
  return { value, confidence: wrapped ? toConfidence((v as Obj).confidence, 0.7) : 0.7 };
}

export function toTaxCode(v: unknown): "NO_VAT" | "VAT_17_5" | "OTHER" | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim().toUpperCase().replace(/\s+/g, "_");
  if (s === "VAT_17_5" || /17[._,]?5/.test(s) || s === "VAT" || s === "STANDARD" || s === "S" || s === "T" || s === "TAXABLE") return "VAT_17_5";
  if (s === "NO_VAT" || /^(0|0%|0_%|ZERO|ZERO_RATED|EXEMPT|E|Z|NONE|NO|NON_TAXABLE|VAT_FREE)$/.test(s) || s.startsWith("NO_VAT") || s.includes("EXEMPT")) return "NO_VAT";
  return "OTHER";
}

const DOC_TYPES = ["receipt", "invoice", "bill", "credit_note", "statement", "other"];

/** Turn a model's parsed JSON into the exact shape the schema expects. */
export function normalizeReply(input: unknown): unknown {
  if (!isObj(input)) return input;
  const v = (isObj(input.extraction) ? input.extraction : isObj(input.data) ? input.data : input) as Obj;
  const docType = String(v.document_type ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const currency = field(v.currency, (x) => {
    const s = str(x)?.toUpperCase().replace(/[^A-Z$]/g, "");
    if (!s) return null;
    if (s === "$" || s === "BDS" || s === "BDSD" || s === "BB$" || s === "BBD$") return "BBD";
    if (s === "US$" || s === "USD$" || s === "US") return "USD";
    return /^[A-Z]{3}$/.test(s) ? s : null;
  });
  const lines = Array.isArray(v.lines) ? v.lines : Array.isArray(v.items) ? v.items : Array.isArray(v.line_items) ? v.line_items : [];
  return {
    is_receipt: toBool(v.is_receipt, true),
    document_type: DOC_TYPES.includes(docType) ? docType : docType === "creditnote" ? "credit_note" : "other",
    handwritten: toBool(v.handwritten, false),
    supplier: field(v.supplier, str),
    date: field(v.date, toIsoDate),
    bill_no: field(v.bill_no ?? v.invoice_number ?? v.receipt_number, str),
    currency: currency.value === null && v.currency === undefined ? { value: null, confidence: 0 } : currency,
    payment_status: field(v.payment_status, (x) => {
      const s = String(x).trim().toLowerCase();
      return s === "paid" || s === "unpaid" ? s : /due|owing|outstanding|credit|account|on_account/.test(s) ? "unpaid" : /cash|card|paid|settled/.test(s) ? "paid" : null;
    }),
    payment_method: field(v.payment_method, str),
    subtotal: field(v.subtotal, toNumber),
    vat: field(v.vat ?? v.tax, toNumber),
    total: field(v.total, toNumber),
    suggested_category: field(v.suggested_category ?? v.category, str),
    lines: lines.filter(isObj).map((l) => ({
      description: str(l.description ?? l.item ?? l.name) ?? "",
      quantity: toNumber(l.quantity ?? l.qty),
      unit: str(l.unit),
      unit_price: toNumber(l.unit_price ?? l.price),
      amount: toNumber(l.amount ?? l.total ?? l.line_total),
      tax_code: toTaxCode(l.tax_code ?? l.tax),
      tax_amount: toNumber(l.tax_amount),
      confidence: toConfidence(l.confidence, 0.7),
      plain: str(l.plain ?? l.plain_description ?? l.simple_description),
      account: str(l.account ?? l.account_name),
    })),
    notes: typeof v.notes === "string" ? v.notes : v.notes == null ? null : JSON.stringify(v.notes),
    adjustments: (() => {
      // A list, or separate fields such as "empties_deposit": 0.04 or "discount": -2.
      const out: { description: string; amount: number; kind: "deposit" | "discount" | "fee" | "rounding" | "other" }[] = [];
      const list = Array.isArray(v.adjustments) ? v.adjustments : Array.isArray(v.other_charges) ? v.other_charges : [];
      for (const a of list) {
        if (!isObj(a)) continue;
        const amount = toNumber(isObj(a.amount) ? a.amount.value : a.amount);
        const description = str(a.description ?? a.label ?? a.name) ?? "Other charge";
        if (amount === null || amount === 0) continue;
        const k = adjustmentKind(`${String(a.kind ?? "")} ${description}`);
        out.push({ description, amount, kind: (["deposit", "discount", "fee", "rounding", "other"] as const).find((x) => x === a.kind) ?? k?.kind ?? "other" });
      }
      if (!out.length)
        for (const key of ["empties_deposit", "deposit", "bottle_deposit", "discount", "rounding", "delivery_fee", "delivery", "service_charge"]) {
          const raw = v[key];
          const amount = toNumber(isObj(raw) ? raw.value : raw);
          if (amount === null || amount === 0) continue;
          const k = adjustmentKind(key)!;
          out.push({ description: k.name, amount: k.kind === "discount" ? -Math.abs(amount) : amount, kind: k.kind });
        }
      return out.length ? out : undefined;
    })(),
    date_as_printed: str(v.date_as_printed ?? (isObj(v.date) ? v.date.as_printed : undefined)),
    supplier_details: (() => {
      const d = isObj(v.supplier_details) ? v.supplier_details : {};
      const one = (x: unknown) => (isObj(x) && "value" in x ? str(x.value) : str(x));
      const out = {
        phone: one(d.phone ?? v.supplier_phone ?? v.phone),
        vat_number: one(d.vat_number ?? d.vat_reg_no ?? d.tin ?? v.vat_number ?? v.supplier_vat_number),
        address: one(d.address ?? v.supplier_address),
      };
      return out.phone || out.vat_number || out.address ? out : null;
    })(),
    // Notes the buyer wrote on the document (ADM-08): objects or plain strings, under a few names.
    annotations: (() => {
      const list = Array.isArray(v.annotations) ? v.annotations : Array.isArray(v.handwritten_notes) ? v.handwritten_notes : Array.isArray(v.buyer_notes) ? v.buyer_notes : null;
      if (!list) return undefined;
      const out: { text: string; confidence: number }[] = [];
      for (const a of list) {
        const text = typeof a === "string" ? a.trim() : isObj(a) ? (str(a.text ?? a.value ?? a.note) ?? "") : "";
        if (text) out.push({ text: text.slice(0, 200), confidence: isObj(a) ? toConfidence(a.confidence, 0.7) : 0.7 });
      }
      return out.slice(0, 20);
    })(),
  };
}
