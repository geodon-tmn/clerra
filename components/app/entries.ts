import type { Entry } from "@/lib/documents";
import { entryStatus } from "@/lib/documents";
import { dayLabel, type EntryRow } from "./format";

export { amount, dayLabel, type EntryRow } from "./format";

const num = (v: string | null) => (v === null ? null : Number(v));

/** What the entries table needs, as plain values the browser can receive. */
export function toRow(e: Entry): EntryRow {
  return {
    id: e.id,
    date: dayLabel(e.docDate),
    sent: e.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "America/Barbados" }),
    supplier: e.supplierName,
    fileName: e.fileName,
    billNo: e.billNo,
    category: e.category,
    paid: e.paymentStatus === "paid" ? "Paid" : e.paymentStatus === "unpaid" ? "Unpaid" : null,
    subtotal: num(e.subtotal),
    vat: num(e.vat),
    total: num(e.total),
    currency: e.currency || "BBD",
    status: entryStatus(e),
    isImage: e.mimeType.startsWith("image/"),
    fileKind: e.mimeType === "application/pdf" ? "PDF" : e.mimeType === "text/csv" ? "CSV" : e.mimeType.startsWith("image/") ? "Photo" : "Excel",
    duplicateOf: e.duplicateOf,
    lines: e.lines,
  };
}
