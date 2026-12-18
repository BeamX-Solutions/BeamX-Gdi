import type { Metadata } from "next";
import { PRIVATE_PAGE_ROBOTS } from "@/lib/seo";
import Link from "next/link";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { claimGrants } from "@/auth/grants";
import { sessionUser } from "@/auth/session";
import { parsePaymentNotice } from "@/billing/checkout";
import { billingConfig } from "@/billing/config";
import {
  decodeCursor,
  encodeCursor,
  HISTORY_PAGE_SIZE,
} from "@/billing/history";
import { expiryDate, expiryState } from "@/billing/pricing";
import { BuyPacks } from "@/components/credits/buy-packs";
import { CreditHistory } from "@/components/credits/credit-history";
import {
  credits as creditsText,
  expiryBannerLine,
  expiryBannerTitle,
  formatDay,
  paymentBanner,
} from "@/components/credits/credit-copy";
import { CreditsBanner } from "@/components/credits/credits-banner";
import {
  PageHeader,
  Panel,
  StatCard,
  StatGrid,
} from "@/components/page/page-parts";
import { Skeleton } from "@/components/ui/skeleton";
import { AccountNav } from "@/components/workspace/account-nav";
import { Header } from "@/components/workspace/header";
import * as credits from "@/db/queries/credits";
import { logEvent } from "@/lib/log";
import { startCheckoutAction } from "./actions";

export const metadata: Metadata = {
  title: "Credits · BeamX Workspace",
  robots: PRIVATE_PAGE_ROBOTS,
};

/**
 * The credits page (spec 0004, AC-13, AC-14, AC-15): balance, held credits, the expiry
 * date (with a banner from 30 days before), the packs to buy, and the history, newest
 * first, 20 a page by cursor. The frame is static; everything from the session streams in
 * behind Suspense. A signed in account's pending grants are claimed on load first, so a
 * missed sign up hook heals here.
 */
export default function CreditsPage({ searchParams }: PageProps<"/credits">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header>
        <AccountNav current="credits" />
      </Header>
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 md:py-10">
        <PageHeader
          title="Credits"
          description="Tools spend credits when they write your report. Chat is free up to a daily limit."
        />
        <Suspense fallback={<CreditsSkeleton />}>
          <CreditsContent searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

function CreditsSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden>
      <Skeleton className="h-28 w-full rounded-xl" />
      <Skeleton className="h-40 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}

const cardClass =
  "flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-4 text-card-foreground shadow-xs md:p-5";

/** Grants never block the page: a failure is logged and heals at the next billable action. */
const claimQuietly = async (userId: string): Promise<void> => {
  try {
    await claimGrants(userId);
  } catch (e) {
    logEvent("grant_claim_failed", {
      userId,
      where: "credits_page",
      error: e instanceof Error ? e.name : "unknown",
    });
  }
};

async function CreditsContent({
  searchParams,
}: Pick<PageProps<"/credits">, "searchParams">) {
  await connection();
  const [user, params] = await Promise.all([
    headers().then(sessionUser),
    searchParams,
  ]);
  const notice = parsePaymentNotice(params.payment);
  const banner = notice === null ? null : paymentBanner(notice);
  const paymentLine =
    banner === null ? null : (
      <CreditsBanner
        tone={banner.tone}
        title={banner.title}
        message={banner.message}
        testId="payment-banner"
      />
    );

  if (user === null)
    return (
      <>
        {paymentLine}
        <section className={cardClass}>
          <p className="font-semibold">Sign in to see your credits</p>
          <p className="text-sm text-muted-foreground">
            Open the chat and sign in to your account. If you just paid, your
            credits are added once Paystack confirms the payment.
          </p>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Go to the chat
          </Link>
        </section>
      </>
    );

  if (!user.isAnonymous) await claimQuietly(user.id);
  const cursor = decodeCursor(params.cursor);
  const [summary, page] = await Promise.all([
    credits.getSummary(user.id),
    credits.listLedger(user.id, cursor, HISTORY_PAGE_SIZE),
  ]);

  const state =
    summary === null
      ? "ok"
      : expiryState(
          new Date(summary.lastActivityAt),
          summary.balance,
          new Date(),
          billingConfig,
        );
  const expires =
    summary === null || summary.balance <= 0
      ? null
      : formatDay(expiryDate(new Date(summary.lastActivityAt), billingConfig));
  const last = page.entries.at(-1);
  const olderHref =
    page.hasMore && last !== undefined
      ? `/credits?cursor=${encodeCursor({ createdAt: last.createdAt, id: last.id })}`
      : null;

  return (
    <>
      {paymentLine}
      {state !== "ok" && expires !== null ? (
        <CreditsBanner
          tone="warn"
          title={expiryBannerTitle}
          message={expiryBannerLine(expires, state === "expired")}
          testId="expiry-banner"
        />
      ) : null}

      <section aria-labelledby="balance-title" className="flex flex-col gap-2">
        <h2 id="balance-title" className="sr-only">
          Balance
        </h2>
        <StatGrid className="md:grid-cols-3">
          <StatCard
            label="Available"
            tone="primary"
            value={creditsText(summary?.available ?? 0)}
          />
          <StatCard
            label="Held for runs in progress"
            value={creditsText(summary?.held ?? 0)}
          />
          <StatCard
            label="Expires"
            value={expires ?? "Never"}
            note={
              expires === null
                ? "No credits to expire"
                : "12 months after your last purchase or tool run"
            }
          />
        </StatGrid>
      </section>

      <Panel title="Buy credits">
        {user.isAnonymous ? (
          <p className="text-sm text-muted-foreground">
            Sign up for a free account in the chat to buy credits. Your answers
            and credits so far are kept.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Paid securely with Paystack, in naira. Prices include VAT.
            </p>
            <BuyPacks
              packs={billingConfig.packs}
              buy={startCheckoutAction}
              returnTo={null}
              layout="cards"
            />
          </div>
        )}
      </Panel>

      <Panel title="History">
        <CreditHistory
          entries={page.entries}
          timeZone={billingConfig.chat.dayTimeZone}
          olderHref={olderHref}
          newestHref={cursor === null ? null : "/credits"}
        />
      </Panel>
    </>
  );
}
