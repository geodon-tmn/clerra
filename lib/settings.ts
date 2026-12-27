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
  /**
   * A date read with at least this confidence is accepted when it's plausible: on or before the day
   * the document was sent and no more than `recentDays` before it (VAL-04). Dates are the field the
   * model is most modest about, even when it reads them right.
   */
  dateConfidenceThreshold: 0.5,
  recentDays: 62,
  /** Dates older than this are flagged, usually a misread year (VAL-05). */
  maxAgeDays: 365,
  /**
   * A supplier is trusted once this many of its latest accepted bills needed no corrections
   * (EXT-09). Fields on its bills read with at least `trustedConfidence` are then not flagged.
   * One corrected bill ends the run.
   */
  trustAfterBills: 5,
  trustedConfidence: 0.6,
  /** Most corrections sent to the model as examples with each document (EXT-09). */
  lessonsInPrompt: 30,
} as const;
