import { CloudAlertIcon, GaugeIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FileNotice } from "./file-copy";

/**
 * The card under a reply that could not use a file (spec 0019, AC-6, AC-7): why a file
 * could not be read, or when the client can attach again. It has no button: the chat
 * goes on, and the file's chip keeps its own status.
 */
export function FileNoticeCard({ notice }: { readonly notice: FileNotice }) {
  const failed = notice.tone === "failed";
  const Icon = failed ? CloudAlertIcon : GaugeIcon;
  return (
    <section
      aria-label={notice.title}
      data-file-notice={notice.tone}
      className={cn(
        "flex w-full min-w-0 items-start gap-3 rounded-xl border bg-card p-4 text-card-foreground md:p-5",
        failed && "border-destructive/40",
      )}
    >
      <Icon
        className={cn(
          "mt-0.5 size-5 shrink-0",
          failed ? "text-destructive" : "text-muted-foreground",
        )}
        aria-hidden
      />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-semibold wrap-anywhere">{notice.title}</p>
        <p className="text-sm wrap-anywhere text-muted-foreground">
          {notice.message}
        </p>
      </div>
    </section>
  );
}
