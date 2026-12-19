ALTER TABLE "documents" ADD COLUMN "subtotal" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "vat" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "payment_status" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "line_count" integer;