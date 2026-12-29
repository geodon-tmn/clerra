/**
 * Facts the privacy statement and terms rely on (WEB-05). Fill in the bracketed values before
 * launch; the pages show a draft notice until DRAFT is false. Change VERSION whenever either
 * page changes in substance, so acceptance can be tied to the wording a person saw.
 */
export const LEGAL = {
  DRAFT: true,
  VERSION: "2026-12-29",
  updated: "29 December 2026",
  /** The person or company that runs Clerra, as registered. */
  operator: "[Legal name of the business that runs Clerra]",
  address: "[Business address], Barbados",
  /** Where privacy requests and notices go. */
  privacyEmail: "[privacy contact email]",
  /** The person responsible for data protection at Clerra. */
  dataProtectionLead: "[Name], Data Protection Officer",
  /** Days after an account closes before its documents and entries are permanently deleted. */
  closedAccountDays: 90,
  /** Months an unanswered sign-up request is kept. */
  leadMonths: 12,
  sessionDays: 30,
} as const;

/**
 * Service providers that process personal data for Clerra (sub-processors). Keep this list
 * current: the terms promise customers notice of changes.
 */
export const SUBPROCESSORS = [
  { name: "Replit", what: "Hosting, database and file storage for the app", where: "United States" },
  { name: "Anthropic", what: "AI that reads documents (Claude, through its commercial API)", where: "United States" },
  { name: "Resend", what: "Sending sign-in and account emails, when email is turned on", where: "United States" },
] as const;

/** Providers that start only when the feature they serve goes live. */
export const UPCOMING_SUBPROCESSORS = [
  { name: "Meta (WhatsApp Business Platform)", what: "Receiving documents and sending short replies on WhatsApp, once WhatsApp sending launches", where: "United States and other countries" },
] as const;
