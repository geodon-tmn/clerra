ALTER TABLE "accounts" ADD COLUMN "source" text DEFAULT 'imported' NOT NULL;--> statement-breakpoint
ALTER TABLE "tax_codes" ADD COLUMN "source" text DEFAULT 'imported' NOT NULL;