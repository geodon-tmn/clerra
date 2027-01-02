import { sql } from "drizzle-orm";
import {
  boolean, index, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updated = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date());

export const role = pgEnum("role", ["admin", "reviewer", "owner", "staff"]);
export const booksType = pgEnum("books_type", ["qbo", "qbd", "zoho", "csv", "xlsx"]);
export const approvalMode = pgEnum("approval_mode", ["automatic", "client_approves"]);
export const clientStatus = pgEnum("client_status", ["setting_up", "active", "paused"]);
/** Pricing plans (BBD 39 / 69 / 119 for 25 / 75 / 150 documents a month). */
export const plan = pgEnum("plan", ["starter", "growth", "pro", "business"]);

/** A business enrolled with Clerra (ADM-01). */
export const clients = pgTable("clients", {
  id: id(),
  name: text("name").notNull(),
  vatRegistered: boolean("vat_registered").notNull().default(true),
  currency: text("currency").notNull().default("BBD"),
  booksType: booksType("books_type").notNull().default("qbo"),
  approvalMode: approvalMode("approval_mode").notNull().default("client_approves"),
  status: clientStatus("status").notNull().default("setting_up"),
  plan: plan("plan"),
  /** Clerra fixes documents that need attention for this business (outsourced review). Set by an admin. */
  managedReview: boolean("managed_review").notNull().default(false),
  /** When the account was closed. Its data is permanently erased after LEGAL.closedAccountDays (WEB-05). */
  closedAt: timestamp("closed_at", { withTimezone: true }),
  /** Extra details an admin names for this business, e.g. "Unit" with its unit numbers (ADM-08). */
  customFields: jsonb("custom_fields").$type<{ key: string; label: string; values: string[]; required: boolean }[]>().notNull().default([]),
  createdAt: created(),
  updatedAt: updated(),
});

/** People who sign in. Reviewers and admins belong to no client (ADM-02). */
export const users = pgTable(
  "users",
  {
    id: id(),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    whatsappNumber: text("whatsapp_number"),
    role: role("role").notNull(),
    active: boolean("active").notNull().default(true),
    lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
    /** scrypt hash of the person's password; null until they choose one (POR-01). */
    passwordHash: text("password_hash"),
    /** Which version of the Terms and Privacy statement the person accepted, and when (WEB-05). */
    termsVersion: text("terms_version"),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
    /** Hash of the one-time setup code an admin gives them for the first sign-in or a reset. */
    setupCodeHash: text("setup_code_hash"),
    setupCodeExpiresAt: timestamp("setup_code_expires_at", { withTimezone: true }),
    failedSignIns: integer("failed_sign_ins").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex("users_email_unique").on(sql`lower(${t.email})`), index("users_client_idx").on(t.clientId)],
);

/** One-time sign-in links; only a hash of the token is stored (POR-01). */
export const loginTokens = pgTable("login_tokens", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: created(),
});

export const sessions = pgTable("sessions", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: created(),
});

/** The business's supplier list, names exactly as in their books (SUP-01). */
export const suppliers = pgTable(
  "suppliers",
  {
    id: id(),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    aliases: jsonb("aliases").$type<string[]>().notNull().default([]),
    defaultAccountId: uuid("default_account_id"),
    defaultTaxCodeId: uuid("default_tax_code_id"),
    terms: text("terms"),
    status: text("status", { enum: ["active", "new"] }).notNull().default("active"),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex("suppliers_client_name_unique").on(t.clientId, t.name)],
);

/** Chart of accounts, full names exactly as in the books (SUP-04). */
export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    type: text("type"),
    /** "imported" from the business's books, or "starter": suggested by Clerra because they had none. */
    source: text("source", { enum: ["imported", "starter"] }).notNull().default("imported"),
    createdAt: created(),
  },
  (t) => [uniqueIndex("accounts_client_name_unique").on(t.clientId, t.fullName)],
);

/** Tax codes, names exactly as in the books (SUP-05). Rate is a fraction, e.g. 0.175. */
export const taxCodes = pgTable(
  "tax_codes",
  {
    id: id(),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    rate: numeric("rate", { precision: 6, scale: 4 }),
    source: text("source", { enum: ["imported", "starter"] }).notNull().default("imported"),
    createdAt: created(),
  },
  (t) => [uniqueIndex("tax_codes_client_name_unique").on(t.clientId, t.name)],
);

/** Service-wide settings (ADM-05). One row. */
export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  vatRate: numeric("vat_rate", { precision: 6, scale: 4 }).notNull().default("0.1750"),
  confidenceThreshold: numeric("confidence_threshold", { precision: 4, scale: 2 }).notNull().default("0.85"),
  duplicateWindowDays: integer("duplicate_window_days").notNull().default(3),
  billNumberRule: text("bill_number_rule").notNull().default("date_supplier"),
  updatedAt: updated(),
});

/** Every change, with who, when, and before and after (AUD-01). */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    clientId: uuid("client_id"),
    userId: uuid("user_id"),
    objectType: text("object_type").notNull(),
    objectId: text("object_id"),
    action: text("action").notNull(),
    oldValue: jsonb("old_value"),
    newValue: jsonb("new_value"),
    at: created(),
  },
  (t) => [index("audit_client_idx").on(t.clientId, t.at)],
);

export const leadStatus = pgEnum("lead_status", ["new", "contacted", "enrolled", "closed"]);

/** Sign-up requests from the website (WEB-03, ADM-03). */
export const leads = pgTable(
  "leads",
  {
    id: id(),
    businessName: text("business_name").notNull(),
    contactName: text("contact_name").notNull(),
    email: text("email").notNull(),
    whatsappNumber: text("whatsapp_number"),
    booksUsed: text("books_used").notNull(),
    receiptsPerMonth: text("receipts_per_month").notNull(),
    status: leadStatus("status").notNull().default("new"),
    /** Which version of the Terms and Privacy statement the person accepted when asking to sign up (WEB-05). */
    termsVersion: text("terms_version"),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "set null" }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index("leads_status_idx").on(t.status, t.createdAt)],
);

/** received → reading → checking (read: the entry is in the business's table) or failed. */
export const docStatus = pgEnum("doc_status", ["received", "reading", "checking", "failed"]);

/**
 * A receipt, bill or invoice a business sent (CAP-04, CAP-05). The original file is stored
 * unchanged under storageKey, with its SHA-256. The summary columns copy the latest extraction,
 * for lists, search and duplicate checks.
 */
export const documents = pgTable(
  "documents",
  {
    id: id(),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "restrict" }),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    /** When the entry was last included in an export file (EXP-04). */
    exportedAt: timestamp("exported_at", { withTimezone: true }),
    channel: text("channel", { enum: ["upload", "whatsapp", "email"] }).notNull().default("upload"),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    status: docStatus("status").notNull().default("received"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    /** Which version of the checks produced `flags` (CHECKS_VERSION in lib/documents.ts). */
    checksVersion: integer("checks_version").notNull().default(0),
    supplierName: text("supplier_name"),
    billNo: text("bill_no"),
    docDate: text("doc_date"),
    subtotal: numeric("subtotal", { precision: 12, scale: 2 }),
    vat: numeric("vat", { precision: 12, scale: 2 }),
    total: numeric("total", { precision: 12, scale: 2 }),
    currency: text("currency"),
    category: text("category"),
    paymentStatus: text("payment_status"),
    lineCount: integer("line_count"),
    flags: jsonb("flags").$type<{ code: string; message: string; field?: string }[]>().notNull().default([]),
    duplicateOf: uuid("duplicate_of"),
    /** The business's custom field values for this entry, by field key, e.g. { unit: "A203" } (ADM-08). */
    custom: jsonb("custom").$type<Record<string, string | null>>().notNull().default({}),
    /**
     * The entry as the business corrected it, in the same shape as a reading. Null until someone
     * edits it; the model's readings in `extractions` are never changed (AUD-02).
     */
    entry: jsonb("entry"),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    editedBy: uuid("edited_by").references(() => users.id, { onDelete: "set null" }),
    /** The business said the entry looks right, so it no longer needs a look. */
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    /** Deleted by the business: hidden from them, kept for Clerra's records (AUD-02, NFR-05). */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedBy: uuid("deleted_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index("documents_client_idx").on(t.clientId, t.createdAt), index("documents_hash_idx").on(t.clientId, t.sha256), index("documents_status_idx").on(t.status)],
);

/** Every model run on a document, never changed or deleted (EXT-05, AUD-02, NFR-11). */
export const extractions = pgTable(
  "extractions",
  {
    id: id(),
    documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "restrict" }),
    clientId: uuid("client_id").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    raw: jsonb("raw").$type<string[]>().notNull(),
    result: jsonb("result"),
    inferred: jsonb("inferred").notNull().default([]),
    flags: jsonb("flags").notNull().default([]),
    error: text("error"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costUsd: numeric("cost_usd", { precision: 10, scale: 6 }),
    ms: integer("ms").notNull().default(0),
    createdAt: created(),
  },
  (t) => [index("extractions_doc_idx").on(t.documentId, t.createdAt), index("extractions_client_idx").on(t.clientId, t.createdAt)],
);

export type Client = typeof clients.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type ExtractionRow = typeof extractions.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type User = typeof users.$inferSelect;
export type Role = (typeof role.enumValues)[number];

/** Each export file made: who, when, which format and period, and which documents (EXP-04, AUD-01). */
export const exportsLog = pgTable(
  "exports",
  {
    id: id(),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    format: text("format").notNull(),
    period: text("period").notNull(),
    documentIds: jsonb("document_ids").$type<string[]>().notNull(),
    billCount: integer("bill_count").notNull(),
    lineCount: integer("line_count").notNull(),
    total: numeric("total", { precision: 14, scale: 2 }),
    fileName: text("file_name").notNull(),
    createdAt: created(),
  },
  (t) => [index("exports_client_idx").on(t.clientId, t.createdAt)],
);
export type ExportRecord = typeof exportsLog.$inferSelect;

/**
 * What the business taught Clerra by correcting a reading, per supplier (EXT-09): how a line's
 * wording should read ("TOM 3LB" is "3 lb tomatoes"), what a supplier's name printed as, and
 * numbers that were misread. Used on the supplier's next bills and sent to the model as examples.
 * The owner can remove one; it's kept, marked removed, for the record (AUD-01).
 */
export const supplierLessons = pgTable(
  "supplier_lessons",
  {
    id: id(),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
    /** The supplier as the business names it, and its normalised form for matching. */
    supplierName: text("supplier_name").notNull(),
    supplierKey: text("supplier_key").notNull(),
    kind: text("kind", { enum: ["wording", "supplier_name", "number"] }).notNull(),
    /** What was printed or read: a line as printed, a name as printed, or which number ("total"). */
    printed: text("printed").notNull(),
    printedKey: text("printed_key").notNull(),
    /** For a number: the value as it was read. */
    readValue: text("read_value"),
    corrected: text("corrected").notNull(),
    times: integer("times").notNull().default(1),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedBy: uuid("removed_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex("supplier_lessons_unique").on(t.clientId, t.supplierKey, t.kind, t.printedKey),
    index("supplier_lessons_client_idx").on(t.clientId, t.updatedAt),
  ],
);
export type SupplierLesson = typeof supplierLessons.$inferSelect;
