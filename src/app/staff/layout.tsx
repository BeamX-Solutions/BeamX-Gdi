import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { StaffShell } from "@/components/staff/staff-shell";
import { PRIVATE_PAGE_ROBOTS } from "@/lib/seo";
import { currentStaff } from "./guard";

// Staff pages read fresh data on every visit (AC-10), so they block by design.
export const instant = false;

export const metadata: Metadata = {
  title: "Staff · BeamX Workspace",
  robots: PRIVATE_PAGE_ROBOTS,
};

/**
 * The staff console frame (spec 0021, AC-1, AC-10). Nothing renders until the guard
 * passes, so a non staff visitor sees only the not found page, never the console.
 */
export default function StaffLayout({
  children,
}: {
  readonly children: ReactNode;
}) {
  return (
    <Suspense fallback={null}>
      <StaffFrame>{children}</StaffFrame>
    </Suspense>
  );
}

async function StaffFrame({ children }: { readonly children: ReactNode }) {
  const staff = await currentStaff();
  return <StaffShell email={staff.email}>{children}</StaffShell>;
}
