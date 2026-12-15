import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { newId } from "../id";
import { user } from "./auth";
import { conversation, message } from "./chat";

const ts = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "string" });

export const fileStatus = pgEnum("file_status", [
  "uploaded",
  "reading",
  "ready",
  "failed",
]);

/**
 * A file a client attached to a chat (spec 0019). The bytes live in private Vercel Blob
 * at `files/<user_id>/<id>`; the text is read once and kept here. The chat link
 * cascades: a file belongs to its chat.
 */
export const file = pgTable(
  "file",
  {
    id: uuid("id").primaryKey().$defaultFn(newId),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    /** Null until the message carrying it is sent. */
    messageId: uuid("message_id").references(() => message.id, {
      onDelete: "set null",
    }),
    blobPathname: text("blob_pathname").notNull().unique(),
    originalName: text("original_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    pageCount: integer("page_count"),
    status: fileStatus("status").notNull().default("uploaded"),
    extractedText: text("extracted_text"),
    extractedTokens: integer("extracted_tokens"),
    failureReason: text("failure_reason"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (t) => [
    index("file_user_idx").on(t.userId),
    index("file_conversation_idx").on(t.conversationId, t.createdAt.desc()),
    check(
      "file_size_max",
      sql`${t.sizeBytes} > 0 AND ${t.sizeBytes} <= 10485760`,
    ),
    check(
      "file_ready_has_text",
      sql`(${t.status} = 'ready') = (${t.extractedText} IS NOT NULL)`,
    ),
  ],
);
