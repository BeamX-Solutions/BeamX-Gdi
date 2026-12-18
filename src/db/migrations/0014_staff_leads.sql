CREATE TYPE "public"."lead_status_kind" AS ENUM('contacted', 'call_booked', 'won', 'not_interested');--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'staff_view_leads';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'staff_export_leads';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'staff_lead_update';--> statement-breakpoint
CREATE TABLE "contact_preference" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"opted_out_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lead_status" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"status" "lead_status_kind" NOT NULL,
	"note" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_status_note_length" CHECK ("lead_status"."note" IS NULL OR char_length("lead_status"."note") BETWEEN 1 AND 500)
);
--> statement-breakpoint
ALTER TABLE "consultation" ADD COLUMN "opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contact_preference" ADD CONSTRAINT "contact_preference_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_status" ADD CONSTRAINT "lead_status_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_status" ADD CONSTRAINT "lead_status_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;