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

