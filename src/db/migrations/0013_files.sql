CREATE TYPE "public"."file_status" AS ENUM('uploaded', 'reading', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "file" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"message_id" uuid,
	"blob_pathname" text NOT NULL,
	"original_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"page_count" integer,
	"status" "file_status" DEFAULT 'uploaded' NOT NULL,
	"extracted_text" text,
	"extracted_tokens" integer,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "file_blob_pathname_unique" UNIQUE("blob_pathname"),
	CONSTRAINT "file_size_max" CHECK ("file"."size_bytes" > 0 AND "file"."size_bytes" <= 10485760),
	CONSTRAINT "file_ready_has_text" CHECK (("file"."status" = 'ready') = ("file"."extracted_text" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "tool_run_answer" ADD COLUMN "file_id" uuid;--> statement-breakpoint
ALTER TABLE "file" ADD CONSTRAINT "file_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file" ADD CONSTRAINT "file_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file" ADD CONSTRAINT "file_message_id_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."message"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "file_user_idx" ON "file" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "file_conversation_idx" ON "file" USING btree ("conversation_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "tool_run_answer" ADD CONSTRAINT "tool_run_answer_file_id_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."file"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tool_run_answer_file_idx" ON "tool_run_answer" USING btree ("file_id");