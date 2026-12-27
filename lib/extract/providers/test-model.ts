import type { Provider } from "./types";

/**
 * A stand-in model for end-to-end tests, used only when CLERRA_TEST_MODEL=1 is set. It returns
 * the fictional Island Produce bill for every document. Never set this on a real server.
 */
export function testProvider(): Provider | null {
  if (process.env.CLERRA_TEST_MODEL !== "1") return null;
  const reply = {
    is_receipt: true, document_type: "bill", handwritten: false,
    supplier: { value: "Island Produce", confidence: 0.97 }, date: { value: "2026-12-15", confidence: 0.95 },
    bill_no: { value: "45", confidence: 0.95 }, currency: { value: "BBD", confidence: 0.99 },
    payment_status: { value: "unpaid", confidence: 0.9 }, payment_method: { value: null, confidence: 0.5 },
    subtotal: { value: 40, confidence: 0.95 }, vat: { value: 7, confidence: 0.95 }, total: { value: 47, confidence: 0.97 },
    suggested_category: { value: "Food Cost", confidence: 0.8 },
    lines: [
      { description: "TOM 3LB @ 10.00", plain: "3 lb tomatoes", quantity: 3, unit: "lb", unit_price: 10, amount: 30, tax_code: "VAT_17_5", tax_amount: 5.25, confidence: 0.95 },
      { description: "2 ea @ $5 for bag onions", plain: "2 bags onions", quantity: 2, unit: "bag", unit_price: 5, amount: 10, tax_code: "VAT_17_5", tax_amount: 1.75, confidence: 0.95 },
    ],
    notes: null,
  };
  return {
    id: "test",
    model: "test-island-produce",
    async call(file) {
      await new Promise((r) => setTimeout(r, 800));
      // A file named like "blurry…" reads with problems: no date, an unclear total, another bill number.
      // A file named like "not-a-receipt…" isn't a receipt (a menu, a photo sent by mistake).
      const r = /blurry/i.test(file.name)
        ? { ...reply, date: { value: null, confidence: 0 }, total: { value: 47, confidence: 0.4 }, bill_no: { value: "77", confidence: 0.95 } }
        : /not-a-receipt/i.test(file.name)
          ? { ...reply, is_receipt: false, document_type: "other", supplier: { value: null, confidence: 0 }, total: { value: null, confidence: 0 }, lines: [] }
          : reply;
      return { text: JSON.stringify(r), inputTokens: 0, outputTokens: 0 };
    },
  };
}
