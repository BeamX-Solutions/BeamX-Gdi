/**
 * The landing page's words (spec 0018, AC-3). A first draft for the team to edit; pure,
 * so every string and the price line are tested in one place.
 */
import { credits } from "@/components/credits/credit-copy";

/** One tool as the landing page shows it, read from the tool module by the route. */
export type LandingTool = {
  readonly id: string;
  readonly name: string;
  /** The tool's own one line summary. */
  readonly summary: string;
  readonly creditPrice: number;
};

export const HERO = {
  eyebrow: "Your AI business adviser",
  supporting:
    "Chat with BeamX to check an idea, measure your business health or build a marketing plan, with reports written for Nigerian small businesses.",
  cta: "Start free",
  note: "No sign up needed to start",
} as const;

export const PREVIEW = {
  label: "A short example chat with BeamX",
  reportTitle: "Idea check",
} as const;

export const TOOLS_SECTION = {
  title: "Three tools, one chat",
  intro:
    "Tell BeamX what you need and it picks the right tool. You pay only when a tool writes your report.",
} as const;

export const STEPS_SECTION = {
  title: "How it works",
  steps: [
    {
      title: "Tell us about your business",
      text: "Say what you want in your own words, the way you would to a friend.",
    },
    {
      title: "Answer a few questions",
      text: "Tap an answer or type your own. You can change any answer before your results are scored.",
    },
    {
      title: "Get your report and talk to an adviser",
      text: "Read your score and your plan, download it as a PDF, and book a call to talk it through.",
    },
  ],
} as const;

/** The small product fragments drawn above each step: real words from the bakery example. */
export const STEP_SAMPLES = {
  message: "I want to open a small bakery in Ibadan",
  question: "What kind of business is it?",
  options: ["Food and drinks", "Retail", "Something else"],
  picked: "Food and drinks",
  score: 62,
  max: 100,
  verdictLabel: "Needs work",
} as const;

/** The report page tucked behind the hero preview. */
export const REPORT_SHEET = {
  title: "Your next steps",
} as const;

export const CALL_SECTION = {
  title: "A free strategy call with a real adviser",
  text: "Once your report is ready, book 30 minutes with a BeamX adviser to turn it into your next steps. The call is free.",
  cta: "Start free",
} as const;

export const PRIVACY_LINE = {
  text: "Your answers stay private. We never sell your data, use it for advertising, or use it to train AI models.",
  link: "Read our privacy notice",
} as const;

export const FOOTER = {
  terms: "Terms of use",
  privacy: "Privacy notice",
  site: "beamxsolutions.com",
} as const;

const naira = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  maximumFractionDigits: 0,
});

/** "30 credits (₦3,000)": the run price and what it costs in naira. */
export const toolPrice = (creditPrice: number, ngnPerCredit: number): string =>
  `${credits(creditPrice)} (${naira.format(creditPrice * ngnPerCredit)})`;

/** "© 2026 BeamX Solutions". */
export const copyright = (year: number, company: string): string =>
  `© ${year} ${company}`;
