import type { LandingTool } from "@/components/landing/landing-copy";
import type { MessageView } from "@/components/workspace/types";
import { tools } from "@/tools/registry";
import { reportFixtures, type ReportFixture } from "./report";

/** The landing page's product preview (spec 0018, AC-3): a short exchange. */
export const previewMessages: readonly MessageView[] = [
  {
    id: "p1",
    role: "user",
    markdown: "I want to open a small bakery in Ibadan. Is it a good idea?",
    streaming: false,
  },
  {
    id: "p2",
    role: "assistant",
    markdown:
      "Let's find out with the Idea check: ten quick questions, then I score your idea and show what to fix first.",
    streaming: false,
  },
];

/** ...and the score card that follows it. */
export const previewReport: ReportFixture = reportFixtures.caution;

/** The three tools as the landing page lists them, from their modules. */
export const landingTools: readonly LandingTool[] = tools.map((t) => ({
  id: t.id,
  name: t.name,
  summary: t.summary,
  creditPrice: t.creditPrice,
}));
