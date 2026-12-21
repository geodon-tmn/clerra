/**
 * Other charges after VAT (LIN-07): amounts between the VAT-inclusive amount and the total payable
 * that aren't goods, such as an empties deposit, a discount, delivery or rounding. They're added
 * to subtotal + VAT when checking the total, and exported as their own lines without VAT.
 */
import type { Extraction } from "./schema";
import { SETTINGS } from "../settings";

export type Adjustment = NonNullable<Extraction["adjustments"]>[number];
const r2 = (n: number) => Math.round(n * 100) / 100;

export const adjustmentTotal = (e: Pick<Extraction, "adjustments">) => r2((e.adjustments ?? []).reduce((t, a) => t + a.amount, 0));

/** The total payable less other charges: what the goods and their VAT come to. */
export const goodsTotal = (e: Extraction) => (e.total.value === null ? null : r2(e.total.value - adjustmentTotal(e)));

const KINDS: [RegExp, Adjustment["kind"], string][] = [
  [/empt(y|ies)|bottle|crate|container|deposit|returnable/i, "deposit", "Empties deposit"],
  [/discount|rebate|promo/i, "discount", "Discount"],
  [/round/i, "rounding", "Rounding"],
  [/deliver|freight|shipping|service charge|gratuity|tip\b|surcharge|fee/i, "fee", "Delivery or service charge"],
];

/** The kind of charge a label describes, or null. */
export function adjustmentKind(label: string): { kind: Adjustment["kind"]; name: string } | null {
  for (const [re, kind, name] of KINDS) if (re.test(label)) return { kind, name };
  return null;
}

/**
 * A reading made before other charges were read separately can still say what the gap is: when
 * subtotal + VAT is a little short of (or over) the total and the document mentions a deposit,
 * discount, delivery or rounding, that gap is taken to be the charge.
 */
export function explainGap(e: Extraction): Adjustment | null {
  if (e.adjustments?.length) return null;
  const { value: total } = e.total;
  const { value: subtotal } = e.subtotal;
  const { value: vat } = e.vat;
  if (total === null || subtotal === null || vat === null) return null;
  const gap = r2(total - subtotal - vat);
  if (Math.abs(gap) <= SETTINGS.amountTolerance || Math.abs(gap) > Math.max(5, total * 0.1)) return null;
  const text = [e.notes ?? "", ...e.lines.map((l) => l.description)].join(" ");
  const k = adjustmentKind(text);
  if (!k || (k.kind === "discount") !== gap < 0) return null;
  return { description: k.name, amount: gap, kind: k.kind };
}
