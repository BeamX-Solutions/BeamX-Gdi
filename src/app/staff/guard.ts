import { headers } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";
import { requireStaff, type StaffMember } from "@/auth/staff";

/**
 * The staff member for this request, once per request (React `cache`), or the not found
 * page (spec 0021, AC-1). The layout and each page await it before any staff read.
 */
export const currentStaff = cache(async (): Promise<StaffMember> => {
  await connection();
  return requireStaff(await headers());
});
