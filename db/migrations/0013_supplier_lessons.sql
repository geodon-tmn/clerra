CREATE TABLE "supplier_lessons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"supplier_name" text NOT NULL,
	"supplier_key" text NOT NULL,
	"kind" text NOT NULL,
	"printed" text NOT NULL,
	"printed_key" text NOT NULL,
	"read_value" text,
	"corrected" text NOT NULL,
	"times" integer DEFAULT 1 NOT NULL,
	"document_id" uuid,
	"created_by" uuid,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "supplier_lessons" ADD CONSTRAINT "supplier_lessons_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_lessons" ADD CONSTRAINT "supplier_lessons_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_lessons" ADD CONSTRAINT "supplier_lessons_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_lessons" ADD CONSTRAINT "supplier_lessons_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_lessons_unique" ON "supplier_lessons" USING btree ("client_id","supplier_key","kind","printed_key");--> statement-breakpoint
CREATE INDEX "supplier_lessons_client_idx" ON "supplier_lessons" USING btree ("client_id","updated_at");