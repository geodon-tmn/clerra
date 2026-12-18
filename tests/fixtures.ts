import type { Extraction, Answer } from "@/lib/extract/schema";

const f = <T>(value: T, confidence = 0.97) => ({ value, confidence });

/** A clean read of the fictional Island Produce sample receipt. */
export const islandProduce = (): Extraction => ({
  is_receipt: true,
  document_type: "bill",
  handwritten: false,
  supplier: f("Island Produce"),
  date: f("2026-11-25"),
  bill_no: f("45"),
  currency: f("BBD"),
  payment_status: f<"paid" | "unpaid">("unpaid"),
  payment_method: f<string | null>(null, 0.5),
  subtotal: f(40),
  vat: f(7),
  total: f(47),
  suggested_category: f("Food and beverage cost"),
  lines: [
    { description: "Tomatoes 3 lb", quantity: 3, unit: "lb", unit_price: 10, amount: 30, tax_code: "VAT_17_5", tax_amount: 5.25, confidence: 0.95 },
    { description: "Onions 2 lb", quantity: 2, unit: "lb", unit_price: 5, amount: 10, tax_code: "VAT_17_5", tax_amount: 1.75, confidence: 0.95 },
  ],
  notes: null,
});

export const islandProduceAnswer = (): Answer => ({
  supplier: "Island Produce",
  date: "2026-11-25",
  bill_no: "45",
  currency: "BBD",
  payment_status: "unpaid",
  subtotal: 40,
  vat: 7,
  total: 47,
  lines: [
    { description: "Tomatoes 3 lb", quantity: 3, amount: 30, tax_code: "VAT_17_5", tax_amount: 5.25 },
    { description: "Onions 2 lb", quantity: 2, amount: 10, tax_code: "VAT_17_5", tax_amount: 1.75 },
  ],
  handwritten: false,
});
