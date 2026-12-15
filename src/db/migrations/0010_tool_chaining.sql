ALTER TYPE "public"."answer_source" ADD VALUE 'run';--> statement-breakpoint
ALTER TABLE "tool_run" ADD COLUMN "source_run_id" uuid;--> statement-breakpoint
ALTER TABLE "tool_run" ADD CONSTRAINT "tool_run_source_run_id_tool_run_id_fk" FOREIGN KEY ("source_run_id") REFERENCES "public"."tool_run"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tool_run_source_run_idx" ON "tool_run" USING btree ("source_run_id");