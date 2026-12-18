import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Header } from "@/components/workspace/header";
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

const NAV_LINK =
  "inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-medium whitespace-nowrap underline-offset-4 hover:underline";

async function StaffFrame({ children }: { readonly children: ReactNode }) {
  const staff = await currentStaff();
  return (
    <div className="flex min-h-dvh flex-col">
      <Header>
        <nav
          aria-label="Staff"
          className="flex min-w-0 items-center gap-1 overflow-x-auto"
        >
          <Link href="/staff/overview" className={NAV_LINK}>
            Overview
          </Link>
          <Link href="/staff/leads" className={NAV_LINK}>
            Leads
          </Link>
          <Link href="/staff" className={NAV_LINK}>
            Clients
          </Link>
          <Link href="/staff/audit" className={NAV_LINK}>
            Audit log
          </Link>
          <span className="hidden px-2 text-sm text-muted-foreground md:inline">
            {staff.email}
          </span>
        </nav>
      </Header>
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 md:py-10">
        {children}
      </main>
    </div>
  );
}
