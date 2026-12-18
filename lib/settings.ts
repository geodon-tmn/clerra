/** Settings that the admin portal will own later (ADM-05). One place for now. */
export const SETTINGS = {
  /** Standard VAT rate in Barbados. Confirm before go-live. */
  vatRate: 0.175,
  /** Fields below this confidence are flagged for review (VAL-04). */
  confidenceThreshold: 0.85,
  /** Tolerance for subtotal + VAT = total (VAL-02). */
  amountTolerance: 0.02,
  /** Tolerance for lines adding up to the total (LIN-03). */
  lineTolerance: 0.05,
  /** Dates older than this are flagged (VAL-05). */
  maxAgeDays: 90,
} as const;
