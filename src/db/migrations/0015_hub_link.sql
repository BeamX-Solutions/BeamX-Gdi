CREATE TYPE "public"."hub_link_outcome" AS ENUM('created', 'linked');--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'staff_send_to_hub';--> statement-breakpoint
CREATE TABLE "hub_link" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"hub_client_id" integer NOT NULL,
	"outcome" "hub_link_outcome" NOT NULL,
	"sent_by_user_id" uuid,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hub_link_client_id" CHECK ("hub_link"."hub_client_id" > 0)
);
--> statement-breakpoint
ALTER TABLE "hub_link" ADD CONSTRAINT "hub_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hub_link" ADD CONSTRAINT "hub_link_sent_by_user_id_user_id_fk" FOREIGN KEY ("sent_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;