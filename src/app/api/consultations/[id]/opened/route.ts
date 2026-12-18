/**
 * The client opened a strategy call's booking dialog (spec 0022, AC-17). Records the
 * first open on the consultation, owner only; anyone else gets `404`. The card never
 * waits on this.
 */
import type { NextRequest } from "next/server";
import { z } from "zod";
import { sessionUserId } from "@/auth/session";
import * as consultations from "@/db/queries/consultations";

const idSchema = z.uuid();

const json = (status: number, body: unknown): Response =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/consultations/[id]/opened">,
) {
  const { id } = await ctx.params;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return json(400, { code: "invalid_id" });
  const userId = await sessionUserId(request.headers);
  if (userId === null) return json(401, { code: "unauthenticated" });
  return (await consultations.markOpened(userId, parsed.data))
    ? new Response(null, {
        status: 204,
        headers: { "Cache-Control": "no-store" },
      })
    : json(404, { code: "not_found" });
}
