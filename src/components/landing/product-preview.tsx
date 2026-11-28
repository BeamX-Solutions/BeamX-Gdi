import { FileTextIcon } from "lucide-react";
import {
  Message,
  MessageContent,
} from "@/components/ai-elements/message-bubble";
import { CategoryBars } from "@/components/report/category-bars";
import { ScoreHeader } from "@/components/report/score-header";
import type { ReportFixture } from "@/components/fixtures/report";
import type { MessageView } from "@/components/workspace/types";
import { PREVIEW } from "./landing-copy";

/**
 * The product preview (spec 0018, AC-3): the real chat bubbles and report parts, drawn on
 * fixture data. Server rendered and static: it ships no JavaScript, takes no input, and
 * reads as one labelled figure.
 */
export function ProductPreview({
  messages,
  report,
}: {
  readonly messages: readonly MessageView[];
  readonly report: ReportFixture;
}) {
  return (
    <figure
      aria-label={PREVIEW.label}
      className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 text-card-foreground shadow-lg md:p-5"
    >
      <div className="flex flex-col gap-3">
        {messages.map((m) => (
          <Message key={m.id} from={m.role}>
            <MessageContent>
              <p>{m.markdown}</p>
            </MessageContent>
          </Message>
        ))}
      </div>
      <div className="flex min-w-0 flex-col gap-4 rounded-lg border bg-background p-4">
        <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <FileTextIcon aria-hidden className="size-4" />
          {PREVIEW.reportTitle}
        </p>
        <ScoreHeader
          score={report.score}
          max={report.max}
          verdict={report.verdict}
          verdictLabel={report.verdictLabel}
          summary={report.summary}
        />
        <CategoryBars items={report.bars} label="Idea scores by area" />
      </div>
    </figure>
  );
}
