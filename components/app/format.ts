import type { EntryLine, EntryStatus } from "@/lib/documents";

/** Plain values for one row of the entries table; safe to send to the browser. */
export type EntryRow = {
  id: string;
  date: string | null;
  sent: string;
  supplier: string | null;
  fileName: string;
  billNo: string | null;
  category: string | null;
  paid: string | null;
  subtotal: number | null;
  vat: number | null;
  total: number | null;
  currency: string;
  status: EntryStatus;
  /** Fields the reasons point at, to highlight in the form ("supplier", "date", "total", "lines"…). */
  flagFields: string[];
  dateIso: string | null;
  paymentStatus: "paid" | "unpaid" | null;
  edited: boolean;
  canEdit: boolean;
  isImage: boolean;
  fileKind: string;
  duplicateOf: string | null;
  lines: EntryLine[];
  /** The business confirmed the receipt has no date. */
  noDate: boolean;
  /** The reader says this isn't a receipt, bill or invoice (perhaps sent by mistake). */
  notReceipt: boolean;
  /** Corrected or confirmed by Clerra (outsourced review). */
  byClerra: boolean;
  /** When it was sent, ISO, for sorting by most recent. */
  sentAt: string;
  /** How it arrived: "upload", "whatsapp" or "email". */
  source: string;
  /** YYYY-MM the entry belongs to: its bill date, else the day it was sent (Barbados time). */
  month: string;
  /** Custom field values by key, e.g. { unit: "A203" } (ADM-08). */
  custom: Record<string, string | null>;
};

/** The bill date as shown: DD/MM/YYYY, "No date" when confirmed, else null (missing). */
export const billDate = (r: Pick<EntryRow, "date" | "noDate">) => r.date ?? (r.noDate ? "No date" : null);

/** Short date like "25 Nov" for tables. */
export const shortDay = (ddmmyyyy: string | null) => {
  if (!ddmmyyyy || !/^\d{2}\/\d{2}\/\d{4}$/.test(ddmmyyyy)) return ddmmyyyy;
  const [d, m] = ddmmyyyy.split("/");
  return `${Number(d)} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m) - 1]}`;
};

/** VAT code as the bookkeeper's sheet writes it. */
export const vatCodeLabel = (code: string | null) => (code === "VAT_17_5" ? "17.5%" : code === "NO_VAT" ? "No VAT" : code === "OTHER" ? "Other" : "");

/** Is this row's status one the business should act on? */
export const needsAttention = (r: Pick<EntryRow, "status">) => r.status.label === "Needs attention" || r.status.label === "Couldn't read";

/** DD/MM/YYYY for Barbados (internal dates are ISO). */
export const dayLabel = (iso: string | null) => {
  if (!iso) return null;
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

export const amount = (n: number | null) => (n === null ? "" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));


/** "Needs attention" reasons shown in a row: up to 2 in words, else a count (with all of them on the receipt). */
export function rowReasons(r: Pick<EntryRow, "status">): string | null {
  const n = r.status.reasons.length;
  if (!n || r.status.label === "Processing") return null;
  return n <= 2 ? r.status.reasons.join(" · ") : `${n} things need attention`;
}
