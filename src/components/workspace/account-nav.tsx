import Link from "next/link";
import { cn } from "@/lib/utils";

export type AccountPage = "credits" | "profile";

const LINKS: readonly {
  readonly id: AccountPage | "chat";
  readonly href: string;
  readonly label: string;
}[] = [
  { id: "chat", href: "/", label: "Chat" },
  { id: "credits", href: "/credits", label: "Credits" },
  { id: "profile", href: "/profile", label: "Business profile" },
];

/**
 * The account pages' links in the top bar (the Hub portal look): Chat, Credits and
 * Business profile, the current one underlined in brand blue.
 */
export function AccountNav({ current }: { readonly current: AccountPage }) {
  return (
    <nav
      aria-label="Account"
      className="flex min-w-0 items-stretch self-stretch overflow-x-auto"
    >
      {LINKS.map(({ id, href, label }) => (
        <Link
          key={id}
          href={href}
          aria-current={id === current ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors",
            id === current
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
