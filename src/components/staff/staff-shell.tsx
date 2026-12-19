"use client";

import {
  ArrowUpRightIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  ScrollTextIcon,
  TargetIcon,
  UsersRoundIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { authClient } from "@/auth/client";
import { BrandMark } from "@/components/workspace/brand-mark";
import { ThemeToggle } from "@/components/workspace/theme-toggle";
import { cn } from "@/lib/utils";
import { activeStaffNav, initials, type StaffNavId } from "./staff-nav";

const NAV: readonly {
  readonly id: StaffNavId;
  readonly href: string;
  readonly label: string;
  readonly Icon: LucideIcon;
}[] = [
  {
    id: "overview",
    href: "/staff/overview",
    label: "Overview",
    Icon: LayoutDashboardIcon,
  },
  { id: "leads", href: "/staff/leads", label: "Leads", Icon: TargetIcon },
  { id: "clients", href: "/staff", label: "Clients", Icon: UsersRoundIcon },
  {
    id: "audit",
    href: "/staff/audit",
    label: "Audit log",
    Icon: ScrollTextIcon,
  },
];

const FOOT_LINK =
  "flex min-h-10 w-full items-center gap-2.5 rounded-md px-3 text-sm text-muted-foreground whitespace-nowrap transition-colors hover:bg-secondary hover:text-foreground";

const signOut = async () => {
  await authClient.signOut();
  // A full page load, so nothing of the console stays in the router cache.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/");
};

function Brand() {
  return (
    <Link
      href="/staff/overview"
      className="flex min-h-11 items-center gap-2 rounded-md"
    >
      <BrandMark variant="mark" className="shrink-0" />
      <span className="flex flex-col leading-tight">
        <span className="font-semibold">Workspace</span>
        <span className="text-xs text-muted-foreground">BeamX staff</span>
      </span>
    </Link>
  );
}

/**
 * The staff console frame (the Hub look): a white sidebar with the brand, the console
 * pages and the staff member at the bottom from `lg`; below it a top bar with the same
 * links in one scrolling row. One tree, laid out by CSS.
 */
export function StaffShell({
  email,
  children,
}: {
  readonly email: string;
  readonly children: ReactNode;
}) {
  const active = activeStaffNav(usePathname());
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="sticky top-0 z-10 border-b bg-card lg:static lg:border-r lg:border-b-0">
        <aside className="flex flex-col gap-2 px-3 pt-2 lg:sticky lg:top-0 lg:h-dvh lg:gap-4 lg:py-4">
          <div className="flex items-center justify-between gap-2 px-1">
            <Brand />
            <div className="flex items-center lg:hidden">
              <ThemeToggle />
            </div>
          </div>
          <nav
            aria-label="Staff"
            className="-mx-3 flex gap-1 overflow-x-auto px-3 pb-2 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0"
          >
            {NAV.map(({ id, href, label, Icon }) => (
              <Link
                key={id}
                href={href}
                aria-current={active === id ? "page" : undefined}
                className={cn(
                  "flex min-h-11 shrink-0 items-center gap-2.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors lg:min-h-10",
                  active === id
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                <Icon className="size-4.5 shrink-0" aria-hidden />
                {label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto hidden flex-col gap-1 border-t pt-3 lg:flex">
            <div className="flex min-w-0 items-center gap-2.5 pl-1">
              <span
                aria-hidden
                className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
              >
                {initials(email)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-sm font-medium" title={email}>
                  {email}
                </span>
                <span className="text-xs text-muted-foreground">Staff</span>
              </span>
              <ThemeToggle />
            </div>
            <Link href="/new" className={FOOT_LINK}>
              <ArrowUpRightIcon className="size-4 shrink-0" aria-hidden />
              Open the workspace
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              className={FOOT_LINK}
            >
              <LogOutIcon className="size-4 shrink-0" aria-hidden />
              Sign out
            </button>
          </div>
        </aside>
      </div>
      <main className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
        {children}
      </main>
    </div>
  );
}
