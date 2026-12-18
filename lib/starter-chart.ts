/**
 * Starter charts of accounts (SUP-04), for businesses whose books have no usable chart.
 *
 * These are assumptions, not the business's own books. They are stored with source "starter"
 * so the admin, owner and bookkeeper can see which accounts Clerra suggested. The names follow
 * QuickBooks' "Parent:Child" style, and the types are QuickBooks account types, so the list can
 * be imported into QuickBooks or Zoho before the first export.
 */

export type StarterAccount = { name: string; type: "Cost of Goods Sold" | "Expenses" | "Other Expense" | "Fixed Assets" };

export const STARTER_KINDS = [
  ["general", "General business"],
  ["food", "Restaurant, bar or food business"],
  ["retail", "Shop or wholesale"],
  ["trades", "Trades or construction"],
  ["services", "Professional or personal services"],
] as const;
export type StarterKind = (typeof STARTER_KINDS)[number][0];

const COMMON: StarterAccount[] = [
  { name: "Advertising and Marketing", type: "Expenses" },
  { name: "Bank Charges and Fees", type: "Expenses" },
  { name: "Cleaning and Sanitation", type: "Expenses" },
  { name: "Computer and Software", type: "Expenses" },
  { name: "Fuel and Vehicle Expenses", type: "Expenses" },
  { name: "Insurance", type: "Expenses" },
  { name: "Licences and Permits", type: "Expenses" },
  { name: "Meals and Entertainment", type: "Expenses" },
  { name: "Office Supplies", type: "Expenses" },
  { name: "Postage and Courier", type: "Expenses" },
  { name: "Professional Fees", type: "Expenses" },
  { name: "Rent", type: "Expenses" },
  { name: "Repairs and Maintenance", type: "Expenses" },
  { name: "Telephone and Internet", type: "Expenses" },
  { name: "Travel", type: "Expenses" },
  { name: "Utilities", type: "Expenses" },
  { name: "Utilities:Electricity", type: "Expenses" },
  { name: "Utilities:Water", type: "Expenses" },
  { name: "Furniture and Equipment", type: "Fixed Assets" },
  { name: "Other Expenses", type: "Other Expense" },
];

const COGS: StarterAccount = { name: "Cost of Goods Sold", type: "Cost of Goods Sold" };

const BY_KIND: Record<StarterKind, StarterAccount[]> = {
  general: [COGS, { name: "Cost of Goods Sold:Purchases", type: "Cost of Goods Sold" }],
  food: [
    COGS,
    { name: "Cost of Goods Sold:Food Cost", type: "Cost of Goods Sold" },
    { name: "Cost of Goods Sold:Beverage Cost", type: "Cost of Goods Sold" },
    { name: "Cost of Goods Sold:Packaging", type: "Cost of Goods Sold" },
    { name: "Cooking Gas", type: "Expenses" },
    { name: "Kitchen Supplies", type: "Expenses" },
  ],
  retail: [
    COGS,
    { name: "Cost of Goods Sold:Merchandise Purchases", type: "Cost of Goods Sold" },
    { name: "Cost of Goods Sold:Freight and Duty", type: "Cost of Goods Sold" },
    { name: "Packaging and Bags", type: "Expenses" },
    { name: "Store Supplies", type: "Expenses" },
  ],
  trades: [
    COGS,
    { name: "Cost of Goods Sold:Materials", type: "Cost of Goods Sold" },
    { name: "Cost of Goods Sold:Subcontractors", type: "Cost of Goods Sold" },
    { name: "Equipment Rental", type: "Expenses" },
    { name: "Safety Equipment", type: "Expenses" },
    { name: "Tools and Small Equipment", type: "Expenses" },
  ],
  services: [
    { name: "Subcontractors", type: "Expenses" },
    { name: "Subscriptions and Memberships", type: "Expenses" },
    { name: "Supplies", type: "Expenses" },
    { name: "Training and Development", type: "Expenses" },
  ],
};

/** The starter chart for a kind of business: its own accounts first, then the common ones. */
export function starterChart(kind: StarterKind): StarterAccount[] {
  const seen = new Set<string>();
  return [...BY_KIND[kind], ...COMMON].filter((a) => !seen.has(a.name) && seen.add(a.name));
}

/** The two VAT codes QuickBooks uses in Barbados, matching the bookkeeper's import layout. */
export function starterTaxCodes(vatRate: number) {
  return [
    { name: "No VAT (0%)", rate: 0 },
    { name: `${+(vatRate * 100).toFixed(2)}%`, rate: vatRate },
  ];
}

/** A CSV the bookkeeper can import into QuickBooks or Zoho to create the accounts. */
export function chartCsv(rows: { fullName: string; type: string | null }[]) {
  const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return ["Account Name,Type", ...rows.map((r) => `${q(r.fullName)},${q(r.type ?? "")}`)].join("\r\n") + "\r\n";
}
