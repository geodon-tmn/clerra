import type { Entry } from "@/lib/documents";
import { attentionFlags, entryStatus } from "@/lib/documents";
import { dayLabel, type EntryRow } from "./format";

export { amount, dayLabel, type EntryRow } from "./format";

type F = { code: string; field?: string };
const FIELD_KEY: Record<string, string> = { supplier: "supplier", date: "date", total: "total", subtotal: "subtotal", vat: "vat", bill_no: "billNo", currency: "total" };
/** Which form fields each kind of flag is about. */
const FIELDS_FOR: Record<string, (f: F) => string[]> = {
  MISSING_FIELD: (f) => [FIELD_KEY[f.field ?? ""] ?? "supplier"],
  LOW_CONFIDENCE: (f) => (f.field?.startsWith("lines.") ? ["lines"] : [FIELD_KEY[f.field ?? ""] ?? ""]).filter(Boolean),
  TOTAL_MISMATCH: () => ["subtotal", "vat", "total"],
  LINES_MISMATCH: () => ["lines", "total"],
  VAT_RATE: () => ["vat"],
  FUTURE_DATE: () => ["date"],
  SUPPLIER_GUESS: () => ["supplier"],
  ACCOUNT_NOT_IN_CHART: () => ["category"],
  OLD_DATE: () => ["date"],
  HANDWRITTEN: () => ["date", "total"],
  CUSTOM_MISSING: (f) => (f.field ? [f.field] : []),
  CUSTOM_UNKNOWN: (f) => (f.field ? [f.field] : []),
  CUSTOM_UNSURE: (f) => (f.field ? [f.field] : []),
};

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
    flagFields: e.reviewedAt ? [] : [...new Set(attentionFlags(e).flatMap((f) => FIELDS_FOR[f.code]?.(f) ?? []))],
    dateIso: e.docDate,
    paymentStatus: e.paymentStatus === "paid" || e.paymentStatus === "unpaid" ? e.paymentStatus : null,
    edited: e.editedAt !== null,
    canEdit: e.status === "checking" || e.status === "failed",
    noDate: e.noDate,
    source: e.channel,
    sentAt: e.createdAt.toISOString(),
    byClerra: e.byClerra,
    notReceipt: !e.reviewedAt && (e.flags ?? []).some((f) => f.code === "NOT_RECEIPT"),
    month: (e.docDate ?? e.createdAt.toLocaleDateString("en-CA", { timeZone: "America/Barbados" })).slice(0, 7),
    isImage: e.mimeType.startsWith("image/"),
    fileKind: e.mimeType === "application/pdf" ? "PDF" : e.mimeType === "text/csv" ? "CSV" : e.mimeType.startsWith("image/") ? "Photo" : "Excel",
    duplicateOf: e.duplicateOf,
    lines: e.lines,
    custom: e.custom ?? {},
  };
}
