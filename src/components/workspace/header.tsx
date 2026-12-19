"use client";

import { MenuIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { BrandMark } from "./brand-mark";
import { ThemeToggle } from "./theme-toggle";
import { useWorkspace } from "./workspace-context";

/**
 * The top bar. Below `lg` it shows a menu button that opens the history drawer. The theme
 * menu (Light, Dark, System) is always here. `children` fill the space on the right.
 */
export function Header({
  children,
  size = "default",
}: {
  readonly children?: ReactNode;
  /** `large` gives the landing page a taller bar and a bigger logo. */
  readonly size?: "default" | "large";
}) {
  const workspace = useWorkspace();
  const showMenuButton = workspace !== null && !workspace.isDesktop;

  return (
    <header
      className={`flex ${size === "large" ? "h-16" : "h-14"} shrink-0 items-center gap-2 border-b bg-card px-2 md:px-4`}
    >
      {showMenuButton ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Open chat history"
          onClick={() => workspace.setHistoryOpen(true)}
        >
          <MenuIcon aria-hidden />
        </Button>
      ) : null}
      <BrandMark variant="logo" size={size} className="max-[399px]:hidden" />
      <BrandMark variant="mark" size={size} className="min-[400px]:hidden" />
      <span
        className={`border-l pl-3 font-semibold whitespace-nowrap ${size === "large" ? "text-lg" : "text-base"}`}
      >
        Lens
      </span>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        {children}
        <ThemeToggle />
      </div>
    </header>
  );
}
