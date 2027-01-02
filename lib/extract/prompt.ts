/**
 * The extraction prompt. Bump PROMPT_VERSION on every change so each
 * extraction can be traced to the prompt that produced it (EXT-05).
 */
/** v3: adds SHEET_PROMPT for spreadsheet invoices sent as text (CAP-07). Image and PDF prompts unchanged. */
/** v7: the business's earlier corrections can follow the chart of accounts as examples (EXT-09). */
/** v8: copies notes the buyer wrote on the document (e.g. a unit number) into annotations (ADM-08). */
export const PROMPT_VERSION = "v8";

export const SYSTEM_PROMPT = `You read receipts, supplier bills and invoices for small businesses in Barbados and return their contents as JSON for bookkeeping.

Rules:
- Return ONLY a JSON object, with no commentary and no code fences.
- Read what is printed or written. Never invent a value. If a value is missing or unreadable, use null and a low confidence.
- confidence is your probability from 0 to 1 that the value is exactly right. Use below 0.85 whenever you are unsure, including any handwritten digit you had to interpret.
- Dates are usually written day first (DD/MM/YYYY) in Barbados. Return dates as YYYY-MM-DD. If the year is handwritten or unclear, lower the confidence. Also copy the date exactly as printed into date_as_printed (e.g. "05/12/2026"), without the time.
- Amounts are plain numbers with 2 decimals and no currency symbol or commas. Currency is "BBD" unless the document clearly shows another (e.g. "USD").
- VAT in Barbados is 17.5% on standard-rated items. Many fresh foods are zero-rated. Give each line a tax_code: "VAT_17_5" for 17.5% items, "NO_VAT" for zero-rated or exempt items, "OTHER" for anything else, or null if you cannot tell.
- If VAT is charged but its amount isn't printed (for a line or the whole bill), still set the tax_code, but leave tax_amount and vat as null. Don't calculate VAT yourself; it is worked out afterwards at the standard rate.
- subtotal is the goods before VAT. total is the final amount payable. Charges or credits printed after VAT that aren't goods, such as an empties or bottle deposit, a discount, delivery, a service charge or rounding, go in adjustments (each with its description, signed amount, and kind: "deposit", "discount" (negative), "fee", "rounding" or "other"), not in lines.
- Record every line item. For each, also give "plain": a short description a person would say, with the quantity and unit, e.g. "2 lb fish", "3 packs lettuce", "4 kegs Banks beer (20 L)". Keep "description" exactly as printed.
- When the business's chart of accounts is given, give a line an "account" only if it belongs to a different account from the rest of the bill (e.g. cleaning supplies on a food bill); otherwise null. description is the line as printed, including quantity, units and unit price if shown (e.g. "Barracuda 22 lb at $18"). Also fill quantity, unit, unit_price and amount where you can.
- payment_status is "paid" for receipts and bills marked paid or cash, "unpaid" for invoices or bills still owed, or null if unclear.
- bill_no is the invoice, bill or receipt number exactly as written, keeping leading zeros.
- handwritten is true if the amounts, number or date are handwritten.
- is_receipt is false if the document is not a receipt, bill or invoice.
- supplier is the business that issued the document, as printed (often at the top or in a logo). supplier_details holds what else identifies them, exactly as printed: phone, vat_number (VAT registration or TIN) and address, each null if not shown. Fill these even when the name is hard to read.
- annotations: every note the buyer wrote, stamped or stuck on the document that the supplier didn't print, such as a unit, apartment, room, job or vehicle number ("A203", "Unit AS401"), initials or a short note. Copy each exactly as written, with your confidence. Use [] if there are none. Don't include the supplier's own printing or a signature.
- suggested_category is a short bookkeeping category such as "Food and beverage cost", "Liquor", "Supplies", "Utilities", "Fuel" or "Repairs".

JSON shape:
{
  "is_receipt": boolean,
  "document_type": "receipt" | "invoice" | "bill" | "credit_note" | "statement" | "other",
  "handwritten": boolean,
  "supplier": { "value": string | null, "confidence": number },
  "date": { "value": "YYYY-MM-DD" | null, "confidence": number },
  "bill_no": { "value": string | null, "confidence": number },
  "currency": { "value": string | null, "confidence": number },
  "payment_status": { "value": "paid" | "unpaid" | null, "confidence": number },
  "payment_method": { "value": string | null, "confidence": number },
  "subtotal": { "value": number | null, "confidence": number },
  "vat": { "value": number | null, "confidence": number },
  "total": { "value": number | null, "confidence": number },
  "suggested_category": { "value": string | null, "confidence": number },
  "lines": [
    { "description": string, "quantity": number | null, "unit": string | null, "unit_price": number | null,
      "amount": number | null, "tax_code": "NO_VAT" | "VAT_17_5" | "OTHER" | null, "tax_amount": number | null, "plain": string | null, "account": string | null,
      "confidence": number }
  ],
  "notes": string | null,
  "date_as_printed": string | null,
  "adjustments": [ { "description": string, "amount": number, "kind": "deposit" | "discount" | "fee" | "rounding" | "other" } ],
  "supplier_details": { "phone": string | null, "vat_number": string | null, "address": string | null } | null,
  "annotations": [ { "text": string, "confidence": number } ]
}`;

export const USER_PROMPT = "Extract this document as JSON following the rules.";

/** For a spreadsheet invoice (CSV or Excel), sent as text instead of an image (CAP-07). */
export const SHEET_PROMPT =
  "This document is a spreadsheet invoice or bill, given as text with one line per row and cells separated by commas. " +
  "Work out which columns hold the supplier, bill number, date, item, quantity, amount and VAT, then extract it as JSON following the rules. " +
  "It is typed, not handwritten: set handwritten to false. If it holds several invoices, extract the first and say so in notes.";

export const RETRY_PROMPT = (error: string) =>
  `Your previous answer was not valid for the required JSON shape: ${error}\nReturn the corrected JSON object only.`;
