ALTER TABLE "clients" ADD COLUMN "custom_fields" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "custom" jsonb DEFAULT '{}'::jsonb NOT NULL;