/**
 * Server only. The client's contact choice (spec 0022, AC-18): a `contact_preference`
 * row means they opted out; no row means BeamX may email them. Each change is one
 * statement, and setting the same choice twice changes nothing.
 */
import { eq, sql } from "drizzle-orm";
import { db } from "../client";
import { contactPreference } from "../schema";

/** True when BeamX may contact this user (no opt out row). */
export const allowed = async (userId: string): Promise<boolean> => {
  const rows = await db
    .select({ userId: contactPreference.userId })
    .from(contactPreference)
    .where(eq(contactPreference.userId, userId));
  return rows.length === 0;
};

/** Turns contact on (deletes the row) or off (writes it, keeping the first time). */
export const setAllowed = async (
  userId: string,
  allow: boolean,
): Promise<void> => {
  if (allow) {
    await db
      .delete(contactPreference)
      .where(eq(contactPreference.userId, userId));
    return;
  }
  await db
    .insert(contactPreference)
    .values({ userId, optedOutAt: sql`now()` })
    .onConflictDoNothing();
};
