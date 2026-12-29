ALTER TABLE "clients" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "terms_version" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "terms_accepted_at" timestamp with time zone;