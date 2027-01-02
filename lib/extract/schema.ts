import { z } from "zod";

/** A value read from the document plus the model's confidence in it (EXT-02). */
const field = <T extends z.ZodType>(value: T) =>
  z.object({
    value: value.nullable(),
    confidence: z.number().min(0).max(1),
  });

export const TaxCode = z.enum(["NO_VAT", "VAT_17_5", "OTHER"]);
export type TaxCode = z.infer<typeof TaxCode>;

/** One line item on a bill or receipt (LIN-01, LIN-02). */
export const Line = z.object({
  description: z.string(),
  quantity: z.number().nullable(),
  unit: z.string().nullable(),
  unit_price: z.number().nullable(),
  amount: z.number().nullable(),
  tax_code: TaxCode.nullable(),
  tax_amount: z.number().nullable(),
  confidence: z.number().min(0).max(1),
  /** A plain description a person can scan: "2 lb fish", "3 packs lettuce" (POR-04). */
  plain: z.string().nullable().optional(),
  /** This line's account when it differs from the bill's, named exactly as in the chart (EXP-05). */
  account: z.string().nullable().optional(),
  /**
   * This line's own custom field values, when one receipt covers several units, jobs or vehicles
   * (ADM-09). Once a receipt is split, every line carries its own value.
   */
  custom: z.record(z.string(), z.string().nullable()).optional(),
});
export type Line = z.infer<typeof Line>;

/** What a model must return for one document (EXT-01). */
export const Extraction = z.object({
  is_receipt: z.boolean(),
  document_type: z.enum(["receipt", "invoice", "bill", "credit_note", "statement", "other"]),
  handwritten: z.boolean(),
  supplier: field(z.string()),
  date: field(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD")),
  bill_no: field(z.string()),
  currency: field(z.string()),
  payment_status: field(z.enum(["paid", "unpaid"])),
  payment_method: field(z.string()),
  subtotal: field(z.number()),
  vat: field(z.number()),
  total: field(z.number()),
  suggested_category: field(z.string()),
  lines: z.array(Line),
  notes: z.string().nullable(),
  /** What else identifies the supplier, for recognising them on later receipts (EXT-07). */
  supplier_details: z
    .object({ phone: z.string().nullable(), vat_number: z.string().nullable(), address: z.string().nullable() })
    .nullable()
    .optional(),
  /**
   * Charges or credits after VAT that change the amount payable but aren't goods: an empties or
   * bottle deposit, a discount (negative), delivery, a service charge, rounding (LIN-07).
   */
  adjustments: z
    .array(z.object({ description: z.string(), amount: z.number(), kind: z.enum(["deposit", "discount", "fee", "rounding", "other"]) }))
    .optional(),
  /** The date exactly as printed (e.g. "05/12/2026"), so its day/month order can be checked (EXT-08). */
  date_as_printed: z.string().nullable().optional(),
  /** Set when the date's day/month order was decided from the supplier's history (EXT-08). */
  date_order: z.object({ order: z.enum(["DMY", "MDY"]), basis: z.string(), changed: z.boolean() }).optional(),
  /** How the account was set from the business's chart: matched, learned from the supplier, or not in the chart (EXP-05). */
  account_status: z.enum(["matched", "learned", "unmatched"]).optional(),
  /** Set when the supplier was matched or suggested from the business's suppliers (EXT-07). */
  supplier_match: z
    .object({ read: z.string().nullable(), matched: z.string(), score: z.number(), how: z.enum(["name", "history"]), reasons: z.array(z.string()) })
    .optional(),
  /**
   * What Clerra applied from the business's own corrections (EXT-09): the supplier is trusted
   * (recent bills needed no changes, so fields read with fair confidence aren't flagged), and
   * which earlier corrections were used on this reading.
   */
  learned: z.object({ trusted: z.boolean(), applied: z.array(z.string()) }).optional(),
  /**
   * Notes the buyer wrote or stamped on the document, not printed by the supplier: a unit, job or
   * room number, initials (ADM-08). Matched to the business's custom fields after reading.
   */
  annotations: z.array(z.object({ text: z.string(), confidence: z.number().min(0).max(1) })).nullable().optional(),
  /** Custom field values someone set or confirmed on the entry, by field key (ADM-08). */
  custom: z.record(z.string(), z.object({ value: z.string().nullable(), confidence: z.number().min(0).max(1) })).optional(),
});
export type Extraction = z.infer<typeof Extraction>;

/** The corrected values a person saves for a test document: the answer key. */
export const AnswerLine = z.object({
  description: z.string(),
  quantity: z.number().nullable(),
  amount: z.number().nullable(),
  tax_code: TaxCode.nullable(),
  tax_amount: z.number().nullable(),
});
export const Answer = z.object({
  supplier: z.string().nullable(),
  date: z.string().nullable(),
  bill_no: z.string().nullable(),
  currency: z.string().nullable(),
  payment_status: z.enum(["paid", "unpaid"]).nullable(),
  subtotal: z.number().nullable(),
  vat: z.number().nullable(),
  total: z.number().nullable(),
  lines: z.array(AnswerLine),
  handwritten: z.boolean().optional(),
  note: z.string().optional(),
});
export type Answer = z.infer<typeof Answer>;

/** The headline fields scored and shown first. */
export const CORE_FIELDS = ["supplier", "date", "total"] as const;
export const SCALAR_FIELDS = [
  "supplier",
  "date",
  "bill_no",
  "currency",
  "payment_status",
  "subtotal",
  "vat",
  "total",
] as const;
export type ScalarField = (typeof SCALAR_FIELDS)[number];

/** Turn a model extraction into an answer-key draft for a person to correct. */
export function toAnswerDraft(e: Extraction): Answer {
  return {
    supplier: e.supplier.value,
    date: e.date.value,
    bill_no: e.bill_no.value,
    currency: e.currency.value,
    payment_status: e.payment_status.value,
    subtotal: e.subtotal.value,
    vat: e.vat.value,
    total: e.total.value,
    lines: e.lines.map((l) => ({
      description: l.description,
      quantity: l.quantity,
      amount: l.amount,
      tax_code: l.tax_code,
      tax_amount: l.tax_amount,
    })),
    handwritten: e.handwritten,
  };
}
