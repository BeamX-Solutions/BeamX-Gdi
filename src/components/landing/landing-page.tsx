import Link from "next/link";
import {
  ArrowRightIcon,
  CalendarCheckIcon,
  HeartPulseIcon,
  LightbulbIcon,
  MegaphoneIcon,
  ShieldCheckIcon,
  SparklesIcon,
  type LucideIcon,
} from "lucide-react";
import { SIGN_IN_HREF } from "@/components/auth/auth-link";
import { Button } from "@/components/ui/button";
import { Header } from "@/components/workspace/header";
import type { ReportFixture } from "@/components/fixtures/report";
import type { MessageView } from "@/components/workspace/types";
import {
  CALL_SECTION,
  FOOTER,
  HERO,
  PRIVACY_LINE,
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

/** Each tool's icon; an unknown tool gets the sparkles. */
const TOOL_ICONS: Readonly<Record<string, LucideIcon>> = {
  stellar: LightbulbIcon,
  beacon: HeartPulseIcon,
  luna: MegaphoneIcon,
};

const container = "mx-auto w-full max-w-6xl px-4 md:px-6";

function StartButton({ label = HERO.cta }: { readonly label?: string }) {
  return (
    <Button asChild size="lg" className="text-base">
      <Link href={START_HREF} prefetch={CHAT_LINK_PREFETCH}>
        {label}
        <ArrowRightIcon aria-hidden />
      </Link>
    </Button>
  );
}

/** Hero: the headline, the one line, Start free, and the product preview (AC-3). */
export function LandingHero({
  headline,
  preview,
}: {
  readonly headline: string;
  readonly preview: {
    readonly messages: readonly MessageView[];
    readonly report: ReportFixture;
  };
}) {
  return (
    <section
      aria-labelledby="hero-title"
      className="border-b bg-linear-to-b from-accent/60 to-background"
    >
      <div
        className={`${container} grid items-center gap-10 py-12 md:py-16 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:py-24`}
      >
        <div className="flex min-w-0 flex-col items-start gap-6">
          <p className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-sm font-medium text-muted-foreground">
            <span aria-hidden className="size-2 rounded-full bg-brand-orange" />
            {HERO.eyebrow}
          </p>
          <h1
            id="hero-title"
            className="text-4xl leading-tight font-semibold text-balance wrap-anywhere md:text-5xl"
          >
            {headline}
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">
            {HERO.supporting}
          </p>
          <div className="flex flex-col items-start gap-3">
            <StartButton />
            <p className="text-sm text-muted-foreground">{HERO.note}</p>
          </div>
        </div>
        <ProductPreview messages={preview.messages} report={preview.report} />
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
        <ul className="grid gap-4 md:grid-cols-3">
          {tools.map((tool) => {
            const Icon = TOOL_ICONS[tool.id] ?? SparklesIcon;
            return (
              <li
                key={tool.id}
                className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-5 text-card-foreground shadow-sm"
              >
                <span className="flex size-11 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                  <Icon aria-hidden className="size-5" />
                </span>
                <div className="flex flex-1 flex-col gap-2">
                  <h3 className="text-xl font-semibold">{tool.name}</h3>
                  <p className="wrap-anywhere text-muted-foreground">
                    {tool.summary}
                  </p>
                </div>
                <p className="border-t pt-4 text-sm font-medium">
                  {toolPrice(tool.creditPrice, ngnPerCredit)}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** How it works, in three steps (AC-3). */
export function LandingSteps() {
  return (
    <section
      aria-labelledby="steps-title"
      className="border-y bg-muted/50 py-14 md:py-20"
    >
      <div className={`${container} flex flex-col gap-8`}>
        <h2 id="steps-title" className="text-3xl font-semibold">
          {STEPS_SECTION.title}
        </h2>
        <ol className="grid gap-6 md:grid-cols-3">
          {STEPS_SECTION.steps.map((step, i) => (
            <li key={step.title} className="flex min-w-0 gap-4">
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground"
              >
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <h3 className="text-lg font-semibold">{step.title}</h3>
                <p className="text-muted-foreground">{step.text}</p>
              </div>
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
        <div className="flex flex-col gap-6 rounded-2xl bg-primary p-6 text-primary-foreground md:flex-row md:items-center md:justify-between md:p-10">
          <div className="flex min-w-0 gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary-foreground/15">
              <CalendarCheckIcon aria-hidden className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col gap-2">
              <h2 id="call-title" className="text-2xl font-semibold">
                {CALL_SECTION.title}
              </h2>
              <p className="max-w-2xl">{CALL_SECTION.text}</p>
            </div>
          </div>
          <Button
            asChild
            size="lg"
            variant="secondary"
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
  readonly preview: {
    readonly messages: readonly MessageView[];
    readonly report: ReportFixture;
  };
  readonly year: number;
  readonly company: string;
  readonly companySite: string;
  readonly termsHref: string;
  readonly privacyHref: string;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header>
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
