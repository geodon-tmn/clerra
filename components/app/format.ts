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
};

/** DD/MM/YYYY for Barbados (internal dates are ISO). */
export const dayLabel = (iso: string | null) => {
  if (!iso) return null;
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

export const amount = (n: number | null) => (n === null ? "" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));


/** "Needs a look" reasons shown in a row: up to 2 in words, else a count (with all of them on the receipt). */
export function rowReasons(r: Pick<EntryRow, "status">): string | null {
  const n = r.status.reasons.length;
  if (!n || r.status.label === "Reading…") return null;
  return n <= 2 ? r.status.reasons.join(" · ") : `${n} things need a look`;
}
