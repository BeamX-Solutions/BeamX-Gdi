/**
 * `GET /api/files/<id>` streams a client's file to its owner; `DELETE` removes its blob
 * and its row (spec 0019, AC-8, AC-9, AC-15). Anyone else, guests included, gets 404.
 */
import { headers } from "next/headers";
import { z } from "zod";
import { sessionUser } from "@/auth/session";
import * as files from "@/db/queries/files";
import { deleteBlobs, openBlob } from "@/files/blob-store";
import { logEvent } from "@/lib/log";

const notFound = () =>
  Response.json(
    { code: "not_found" },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );

/** `attachment; filename="..."; filename*=UTF-8''...`, safe for any cleaned name. */
const disposition = (name: string): string => {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
};

const owned = async (params: Promise<{ id: string }>) => {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return null;
  const user = await sessionUser(await headers());
  if (user === null || user.isAnonymous) return null;
  const row = await files.getOwned(user.id, id.data);
  return row === null ? null : { user, row };
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const found = await owned(params);
  if (found === null) return notFound();
  const blob = await openBlob(found.row.blobPathname);
  if (blob === null) return notFound();
  return new Response(blob.stream, {
    headers: {
      "Content-Type": found.row.contentType,
      "Content-Length": String(blob.size),
      "Content-Disposition": disposition(found.row.originalName),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const found = await owned(params);
  if (found === null) return notFound();
  // Blob first: a row left behind can be deleted again; the cleanup sweeps a blob left
  // behind by a row that went.
  await deleteBlobs([found.row.blobPathname]);
  await files.removeRow(found.user.id, found.row.id);
  logEvent("file_deleted", { userId: found.user.id, fileId: found.row.id });
  return new Response(null, { status: 204 });
}
