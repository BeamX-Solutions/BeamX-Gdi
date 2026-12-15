# 0019. File upload in the chat: rationale

## Context

BeamX tools ask clients for numbers they often do not know by heart: monthly revenue, costs, customer counts. The real answers sit in documents the client already has, like bank statements, sales sheets and photos of a ledger. Typing them is slow and guesses make reports weaker. Spec 0006 already proposes answers from what the client says in chat (prefill); files are the natural next source, and spec 0002 reserved a table for them.

The forces: Vercel functions run at most 300 seconds and accept small request bodies, so a 10 MB file cannot pass through a route. Many clients use phones on slow mobile networks in Nigeria, so a file must upload once and never travel again. Business documents hold personal data of third parties, so the NDPA rules of spec 0017 (privacy notice, export, deletion) apply. Model calls cost money, so a file must not be sent to a model on every turn.

## Options considered

### Option 1: Private Vercel Blob, direct upload, read once into stored text

The browser uploads straight to a private Blob store with a short lived token from our route. The turn that sends the file reads it once (code for CSV and XLSX, the helper model for PDF and images) and stores the text in Postgres.

**Pros**: no large bodies through functions; one read per file; the stack already runs on Vercel; private access keeps blobs off the public web.
**Cons**: a new paid service; blobs and rows must be kept in step, which needs cleanup.

### Option 2: Store the bytes in Postgres

Upload through a route into a `bytea` column.

**Pros**: one store, deletion follows the row.
**Cons**: function body limits make 10 MB uploads fail; Neon storage is costly for blobs; every download pulls bytes through Frankfurt.

### Option 3: Send the file to the chat model on every turn

Keep only the blob and attach it to each model call.

**Pros**: no extraction step; the model always sees the original.
**Cons**: every turn pays for the whole file again, turns get slow, and prefill and export have no text to work from.

## Rationale

Option 1 is the only one that fits the function limits and the slow network at the same time, and reading once turns a file into plain text that the chat, prefill, export and deletion all reuse. Vercel Blob is chosen over S3 or R2 because the project already deploys on Vercel and the client upload helper handles tokens, size and type limits. The helper model (Haiku) reads PDFs and images because it is fast and cheap and the result is checked by the client before anything is saved; spreadsheets skip the model because code reads them exactly. Text stays the single source after the read, which also lets the context cap and the injection guard work on one known shape.

Files are free with a daily cap because they feed the paid tools rather than being a product on their own, and the cap plus the AI spend cap bound the cost. Accounts only, because a file needs an owner who can come back to delete it.
