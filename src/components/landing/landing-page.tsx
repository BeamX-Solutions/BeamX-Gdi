import Link from "next/link";
import { ArrowRightIcon, ShieldCheckIcon } from "lucide-react";
import { Pill } from "@/components/page/page-parts";
import { XMark } from "@/components/page/x-mark";
import { SIGN_IN_HREF } from "@/components/auth/auth-link";
import { Button } from "@/components/ui/button";
import { Header } from "@/components/workspace/header";
import {
  Message,
  MessageContent,
} from "@/components/ai-elements/message-bubble";
import { VerdictBadge } from "@/components/report/verdict-badge";
import type { ReportFixture } from "@/components/fixtures/report";
import type { MessageView } from "@/components/workspace/types";
import {
  CALL_SECTION,
  FOOTER,
  HERO,
  PRIVACY_LINE,
  REPORT_SHEET,
  STEP_SAMPLES,
  STEPS_SECTION,
  TOOLS_SECTION,
  copyright,
  toolPrice,
  type LandingTool,
} from "./landing-copy";
import { ProductPreview } from "./product-preview";

/** Where Start free goes: the empty chat, which works with no session (AC-4). */
export const START_HREF = "/new";

/**
 * Links into the chat do not prefetch (AC-8). Prefetching `/new` pulls in the whole chat
 * bundle (the markdown renderer, the AI SDK, Zod), about 1 MB, while the landing page is
 * still loading. The chat loads on tap instead.
 */
const CHAT_LINK_PREFETCH = false;

const container = "mx-auto w-full max-w-6xl px-4 md:px-6";

function StartButton({
  label = HERO.cta,
  onBrand = false,
}: {
  readonly label?: string;
  /** White, for the blue hero. */
  readonly onBrand?: boolean;
}) {
  return (
    <Button
      asChild
      size="lg"
      className={
        onBrand
          ? "bg-on-brand text-base text-brand-blue hover:bg-on-brand/90"
          : "text-base"
      }
    >
      <Link href={START_HREF} prefetch={CHAT_LINK_PREFETCH}>
        {label}
        <ArrowRightIcon aria-hidden />
      </Link>
    </Button>
  );
}

/** What the hero's preview draws: the chat, the score, and the report's next steps. */
export type LandingPreview = {
  readonly messages: readonly MessageView[];
  readonly report: ReportFixture;
  readonly nextSteps: readonly string[];
};

/**
 * A printed report page tucked behind the preview, its next steps showing below it: the
 * report the chat ends in. Decorative (the preview figure carries the meaning), so hidden
 * from screen readers and from phones.
 */
function ReportSheet({ steps }: { readonly steps: readonly string[] }) {
  return (
    <div
      aria-hidden
      className="absolute top-16 right-0 bottom-0 hidden w-4/5 rotate-[1.5deg] flex-col justify-end gap-3 rounded-lg border bg-card p-5 text-card-foreground shadow-sm lg:flex"
    >
      <p className="text-sm font-medium text-muted-foreground">
        {REPORT_SHEET.title}
      </p>
      <ol className="flex flex-col gap-2 text-sm">
        {steps.map((step, i) => (
          <li key={step} className="flex gap-3">
            <span className="text-muted-foreground tabular-nums">{i + 1}</span>
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Hero: the headline, the one line, Start free, and the product preview (AC-3). */
export function LandingHero({
  headline,
  preview,
}: {
  readonly headline: string;
  readonly preview: LandingPreview;
}) {
  return (
    <section
      aria-labelledby="hero-title"
      className="relative overflow-hidden border-b bg-linear-155 from-brand-blue from-0% to-brand-navy to-80% text-on-brand"
    >
      <XMark className="-right-40 -bottom-40 size-[36rem] opacity-[0.07]" />
      <div
        className={`${container} relative grid items-center gap-10 py-12 md:py-16 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:py-24`}
      >
        <div className="flex min-w-0 flex-col items-start gap-6">
          <p className="text-sm font-medium opacity-85">{HERO.eyebrow}</p>
          <h1
            id="hero-title"
            className="text-4xl leading-tight font-semibold text-balance wrap-anywhere md:text-5xl"
          >
            {headline}
          </h1>
          <p className="max-w-xl text-lg opacity-90">{HERO.supporting}</p>
          <div className="flex flex-col items-start gap-3">
            <StartButton onBrand />
            <p className="text-sm opacity-85">{HERO.note}</p>
          </div>
        </div>
        <div className="relative min-w-0 lg:pr-10 lg:pb-28">
          <ReportSheet steps={preview.nextSteps} />
          <div className="relative">
            <ProductPreview
              messages={preview.messages}
              report={preview.report}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

/** The three tools with one line and a price each (AC-3). */
export function LandingTools({
  tools,
  ngnPerCredit,
}: {
  readonly tools: readonly LandingTool[];
  readonly ngnPerCredit: number;
}) {
  return (
    <section aria-labelledby="tools-title" className="py-14 md:py-20">
      <div className={`${container} flex flex-col gap-8`}>
        <div className="flex max-w-2xl flex-col gap-3">
          <h2 id="tools-title" className="text-3xl font-semibold">
            {TOOLS_SECTION.title}
          </h2>
          <p className="text-lg text-muted-foreground">{TOOLS_SECTION.intro}</p>
        </div>
        <ul className="grid min-w-0 gap-4 md:grid-cols-3">
          {tools.map((tool) => (
            <li
              key={tool.id}
              className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-5 text-card-foreground shadow-xs"
            >
              <h3 className="text-xl font-semibold">{tool.name}</h3>
              <p className="wrap-anywhere text-muted-foreground">
                {tool.summary}
              </p>
              <p className="mt-auto pt-2">
                <Pill tone="blue" className="tabular-nums">
                  {toolPrice(tool.creditPrice, ngnPerCredit)}
                </Pill>
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * The product fragment above a step: the owner's message, an answer card's chips, the
 * score. Drawn with the real bubble and badge on plain words, decorative (the step text
 * says it), so hidden from screen readers.
 */
function StepSample({ step }: { readonly step: number }) {
  const frame =
    "flex h-36 flex-col justify-center gap-3 rounded-xl border bg-card p-4 text-card-foreground";
  switch (step) {
    case 0:
      return (
        <div aria-hidden className={frame}>
          <Message from="user">
            <MessageContent>
              <p>{STEP_SAMPLES.message}</p>
            </MessageContent>
          </Message>
        </div>
      );
    case 1:
      return (
        <div aria-hidden className={frame}>
          <p className="text-sm font-medium">{STEP_SAMPLES.question}</p>
          <div className="flex flex-wrap gap-2">
            {STEP_SAMPLES.options.map((option) => (
              <span
                key={option}
                className={
                  option === STEP_SAMPLES.picked
                    ? "rounded-full border border-brand-sky bg-accent px-3 py-1 text-sm text-accent-foreground"
                    : "rounded-full border px-3 py-1 text-sm"
                }
              >
                {option}
              </span>
            ))}
          </div>
        </div>
      );
    default:
      return (
        <div aria-hidden className={frame}>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-3xl font-semibold tabular-nums">
              {STEP_SAMPLES.score}
              <span className="text-lg font-medium text-muted-foreground">
                /{STEP_SAMPLES.max}
              </span>
            </p>
            <VerdictBadge verdict="caution" label={STEP_SAMPLES.verdictLabel} />
          </div>
        </div>
      );
  }
}

/** How it works, in three steps (AC-3). */
export function LandingSteps() {
  return (
    <section
      aria-labelledby="steps-title"
      className="border-y bg-card py-14 md:py-20"
    >
      <div className={`${container} flex flex-col gap-8`}>
        <h2 id="steps-title" className="text-3xl font-semibold">
          {STEPS_SECTION.title}
        </h2>
        <ol className="grid gap-6 md:grid-cols-3">
          {STEPS_SECTION.steps.map((step, i) => (
            <li key={step.title} className="flex min-w-0 flex-col gap-2">
              <StepSample step={i} />
              <span
                aria-hidden
                className="pt-2 text-sm font-medium text-muted-foreground tabular-nums"
              >
                {i + 1}
              </span>
              <h3 className="text-lg font-semibold">{step.title}</h3>
              <p className="text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** The free strategy call, then the privacy line (AC-3). */
export function LandingCall({ privacyHref }: { readonly privacyHref: string }) {
  return (
    <section aria-labelledby="call-title" className="py-14 md:py-20">
      <div className={`${container} flex flex-col gap-8`}>
        <div className="flex flex-col gap-6 rounded-xl border bg-card p-6 text-card-foreground md:flex-row md:items-center md:justify-between md:p-8">
          <div className="flex min-w-0 flex-col gap-2">
            <h2 id="call-title" className="text-2xl font-semibold">
              {CALL_SECTION.title}
            </h2>
            <p className="max-w-2xl text-muted-foreground">
              {CALL_SECTION.text}
            </p>
          </div>
          <Button
            asChild
            size="lg"
            className="shrink-0 self-start text-base md:self-center"
          >
            <Link href={START_HREF} prefetch={CHAT_LINK_PREFETCH}>
              {CALL_SECTION.cta}
              <ArrowRightIcon aria-hidden />
            </Link>
          </Button>
        </div>
        <p className="flex items-start gap-3 text-muted-foreground">
          <ShieldCheckIcon aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span>
            {PRIVACY_LINE.text}{" "}
            <Link
              href={privacyHref}
              className="font-medium text-primary underline underline-offset-4"
            >
              {PRIVACY_LINE.link}
            </Link>
          </span>
        </p>
      </div>
    </section>
  );
}

/** Terms, Privacy, beamxsolutions.com and the year (AC-3). */
export function LandingFooter({
  year,
  company,
  companySite,
  termsHref,
  privacyHref,
}: {
  readonly year: number;
  readonly company: string;
  readonly companySite: string;
  readonly termsHref: string;
  readonly privacyHref: string;
}) {
  const link =
    "inline-flex min-h-11 items-center underline-offset-4 hover:underline";
  return (
    <footer className="border-t">
      <div
        className={`${container} flex flex-col gap-2 py-6 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between`}
      >
        <p>{copyright(year, company)}</p>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-6">
            <li>
              <Link href={termsHref} className={link}>
                {FOOTER.terms}
              </Link>
            </li>
            <li>
              <Link href={privacyHref} className={link}>
                {FOOTER.privacy}
              </Link>
            </li>
            <li>
              <a href={companySite} className={link}>
                {FOOTER.site}
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}

/**
 * The public landing page (spec 0018, AC-3): static, from props and fixtures, no session
 * read. The header's Sign in opens the auth dialog on the empty chat (AC-4).
 */
export function LandingPage({
  headline,
  tools,
  ngnPerCredit,
  preview,
  year,
  company,
  companySite,
  termsHref,
  privacyHref,
}: {
  readonly headline: string;
  readonly tools: readonly LandingTool[];
  readonly ngnPerCredit: number;
  readonly preview: LandingPreview;
  readonly year: number;
  readonly company: string;
  readonly companySite: string;
  readonly termsHref: string;
  readonly privacyHref: string;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header size="large">
        <Button asChild variant="outline">
          <Link href={SIGN_IN_HREF} prefetch={CHAT_LINK_PREFETCH}>
            Sign in
          </Link>
        </Button>
      </Header>
      <main className="flex-1">
        <LandingHero headline={headline} preview={preview} />
        <LandingTools tools={tools} ngnPerCredit={ngnPerCredit} />
        <LandingSteps />
        <LandingCall privacyHref={privacyHref} />
      </main>
      <LandingFooter
        year={year}
        company={company}
        companySite={companySite}
        termsHref={termsHref}
        privacyHref={privacyHref}
      />
    </div>
  );
}
