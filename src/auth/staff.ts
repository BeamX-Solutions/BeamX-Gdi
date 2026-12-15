/**
 * Server only. Who may use the staff console (spec 0021, AC-1). `isStaff` is pure;
 * `requireStaff` reads the user fresh from the database (never the cookie cached session
 * or the request cached `pageSessionUser`), so losing a listed email or its verification
 * takes effect on the next request. Everyone else gets the not found page.
 */
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db/client";
import * as audit from "@/db/queries/audit";
import { user } from "@/db/schema";
import { env } from "@/lib/env";
import { auth } from "./auth";
import { isStaff } from "./staff-check";

export type StaffMember = { readonly id: string; readonly email: string };

/**
 * The staff member for this request, or null. A signed in non staff visitor gets a
 * `staff_denied` audit row (at most one an hour); a signed out one writes nothing.
 */
export const staffMember = async (
  headers: Headers,
): Promise<StaffMember | null> => {
  const session = await auth.api.getSession({
    headers,
    query: { disableCookieCache: true },
  });
  if (!session) return null;
  const [fresh] = await db
    .select({
      id: user.id,
      email: user.email,
      emailVerified: user.emailVerified,
      isAnonymous: user.isAnonymous,
    })
    .from(user)
    .where(eq(user.id, session.user.id));
  if (fresh && isStaff(fresh, env.STAFF_EMAILS))
    return { id: fresh.id, email: fresh.email };
  await audit.recordDenied(session.user.id);
  return null;
};

/** `staffMember`, or the not found page. Call before any staff read or write. */
export const requireStaff = async (headers: Headers): Promise<StaffMember> => {
  const member = await staffMember(headers);
  if (!member) notFound();
  return member;
};
