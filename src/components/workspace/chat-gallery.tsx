"use client";

import { useRef, useState, type ReactNode } from "react";
import { billingConfig } from "@/billing/config";
import { coveringPacks } from "@/billing/pricing";
import { PrefillCard } from "@/components/answer-cards/prefill-card";
import { NextStepCard } from "./next-step-card";
import { FileChips } from "@/components/files/file-chips";
import { fileNoticeCopy } from "@/components/files/file-copy";
import { FileNoticeCard } from "@/components/files/file-notice";
import { ConfirmCard } from "@/components/credits/confirm-card";
import { CreditChip } from "@/components/credits/credit-chip";
import { SIGN_UP_LABEL } from "@/components/auth/auth-copy";
import { SavePromptCard } from "@/components/auth/save-prompt-card";
import { ConsultationCardView } from "@/components/consultation/consultation-card";
import { ShortBalanceCard } from "@/components/credits/short-balance-card";
import type { BuyCredits } from "@/components/credits/buy";
import {
  CreditHistory,
  type HistoryEntry,
} from "@/components/credits/credit-history";
import {
  expiryBannerLine,
  expiryBannerTitle,
  paymentBanner,
} from "@/components/credits/credit-copy";
import { CreditsBanner } from "@/components/credits/credits-banner";
import { StopCard } from "@/components/credits/stop-card";
import { ErrorCard } from "@/components/feedback/error-card";
import {
  chatErrorCopy,
  type ChatErrorKind,
} from "@/components/feedback/error-copy";
import { Button } from "@/components/ui/button";
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion";
import {
  budgetQuestion,
  channelsQuestion,
  confidenceQuestion,
  descriptionQuestion,
  longScaleQuestion,
  longUrlMessage,
  lunaProgress,
  openingMessages,
  plainProgress,
  sectorQuestion,
  staffQuestion,
  streamedReply,
} from "@/components/fixtures/chat";
import { failureCopy } from "./chat-request";
import { Composer, type ComposerHandle } from "./composer";
import { ProfileList } from "@/components/profile/profile-list";
import { profileRows } from "@/components/profile/profile-rows";
import { QuestionDemo } from "./question-demo";
import { RunProgressBar } from "./run-progress-bar";
import { StatusLine } from "./status-line";
import { Thread } from "./thread";
import type { MessageView } from "./types";

/** The gallery's Buy: never reaches Paystack, it shows the friendly failure line. */
const demoBuy: BuyCredits = async () => ({
  ok: false,
  error: { code: "paystack_unavailable" },
});

const demoHistory: readonly HistoryEntry[] = [
  {
    id: "h3",
    kind: "purchase",
    amount: 100,
    balanceAfter: 130,
    createdAt: "2026-11-23T10:15:00.000Z",
  },
  {
    id: "h2",
    kind: "run_charge",
    amount: -30,
    balanceAfter: 30,
    createdAt: "2026-11-22T18:40:00.000Z",
  },
  {
    id: "h1",
    kind: "starter_grant",
    amount: 30,
    balanceAfter: 60,
    createdAt: "2026-11-22T18:30:00.000Z",
  },
];

function Block({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h3 className="text-lg font-semibold">{title}</h3>
      {children}
    </div>
  );
}

/**
 * The limit notices the chat can show (spec 0008, "Friendly notices"), and the paid
 * chat ones (spec 0004, AC-9, AC-10).
 */
const limitNoticeKinds: readonly ChatErrorKind[] = [
  "slow_down",
  "chat_daily",
  "chats_daily",
  "runs_daily",
  "spend_cap",
  "chat_credits",
  "chat_credits_guest",
  "free_chat_used",
];

/** One limit notice; Got it dismisses it, as in the live chat. */
function LimitNotice({
  id,
  title,
  message,
  actionLabel,
}: {
  readonly id: string;
  readonly title: string;
  readonly message: string;
  readonly actionLabel: string;
}) {
  const [dismissed, setDismissed] = useState(false);
  return dismissed ? (
    <p className="text-sm text-muted-foreground" data-testid={`gone-${id}`}>
      Dismissed.
    </p>
  ) : (
    <div data-testid={`notice-${id}`}>
      <ErrorCard
        kind="spend_cap"
        title={title}
        message={message}
        action={{ label: actionLabel, onAction: () => setDismissed(true) }}
      />
    </div>
  );
}

/** Chat thread, composer, answer cards, and run progress, on fixture data (spec 0003). */
/** A next step under a Stellar report, for the gallery (spec 0020). */
const NEXT_STEP = {
  sourceRunId: "0193a000-0000-7000-8000-0000000000c1",
  toolId: "luna",
  toolName: "Luna",
  price: 500,
  sentence:
    "Your idea scored 62 out of 100. Luna builds the marketing plan to reach your first customers.",
  existing: null,
} as const;

export function ChatGallery() {
  const composerRef = useRef<ComposerHandle | null>(null);
  const [sent, setSent] = useState<readonly MessageView[]>([]);
  const [paused, setPaused] = useState(false);
  const [streamText, setStreamText] = useState<MessageView | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  function streamReply() {
    if (timer.current !== null) window.clearInterval(timer.current);
    const id = `stream-${Date.now()}`;
    let shown = 0;
    setStatus("Writing your reply…");
    setStreamText({ id, role: "assistant", markdown: "", streaming: true });
    timer.current = window.setInterval(() => {
      shown = Math.min(shown + 8, streamedReply.length);
      const done = shown >= streamedReply.length;
      setStreamText({
        id,
        role: "assistant",
        markdown: streamedReply.slice(0, shown),
        streaming: !done,
      });
      if (done) {
        setStatus(null);
        if (timer.current !== null) window.clearInterval(timer.current);
      }
    }, 40);
  }

  return (
    <div className="flex flex-col gap-10">
      <Block title="Live conversation">
        <p className="text-muted-foreground">
          Answer the card, press Edit to change it, or type in the composer.
        </p>
        <div
          data-testid="live-conversation"
          className="flex h-[34rem] min-w-0 flex-col overflow-hidden rounded-xl border bg-background"
        >
          <RunProgressBar
            toolName="Idea Check"
            done={paused ? 3 : 2}
            total={12}
            onPause={() => setPaused(true)}
          />
          <Thread
            label="Live conversation thread"
            messages={[...openingMessages, ...sent]}
            status={null}
          >
            <QuestionDemo
              question={sectorQuestion}
              progress={plainProgress}
              onAnswered={() => composerRef.current?.focus()}
            />
          </Thread>
          <Composer
            ref={composerRef}
            hint="Or type your answer"
            onSend={(text) =>
              setSent((list) => [
                ...list,
                {
                  id: `u-${list.length}`,
                  role: "user",
                  markdown: text,
                  streaming: false,
                },
              ])
            }
          />
        </div>
        <p className="text-sm text-muted-foreground" aria-live="off">
          Paused: {paused ? "yes" : "no"}
        </p>
      </Block>

      <Block title="Streaming reply and live region">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={streamReply}>Stream a reply</Button>
          <Suggestions>
            <Suggestion suggestion="How healthy is my business?" />
            <Suggestion suggestion="I have a business idea" />
          </Suggestions>
        </div>
        <div
          data-testid="stream-thread"
          className="flex h-52 min-w-0 flex-col overflow-hidden rounded-xl border bg-background"
        >
          <Thread
            label="Streaming thread"
            messages={[longUrlMessage, ...(streamText ? [streamText] : [])]}
            status={status}
          />
        </div>
      </Block>

      <Block title="Answer cards">
        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          <QuestionDemo question={channelsQuestion} progress={lunaProgress} />
          <QuestionDemo question={confidenceQuestion} />
          <QuestionDemo question={longScaleQuestion} />
          <QuestionDemo question={descriptionQuestion} />
          <QuestionDemo question={staffQuestion} />
          <QuestionDemo question={budgetQuestion} />
        </div>
      </Block>

      <Block title="Answered bubble, locked">
        <QuestionDemo
          question={{ ...sectorQuestion, id: "locked" }}
          editable={false}
        />
      </Block>

      <Block title="Run progress bar">
        <div className="flex flex-col gap-3 overflow-hidden rounded-xl border">
          <RunProgressBar
            toolName="Luna: full marketing plan"
            done={17}
            total={48}
            onPause={() => undefined}
          />
          <RunProgressBar
            toolName="Idea Check"
            done={0}
            total={12}
            onPause={() => undefined}
          />
        </div>
      </Block>

      <Block title="Business profile">
        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          <div data-testid="profile-demo">
            <ProfileList
              rows={profileRows(
                [
                  {
                    key: "business_name",
                    value: "Ada Foods",
                    sourceToolId: "beacon",
                    updatedAt: "2026-11-24T10:00:00Z",
                  },
                  {
                    key: "industry",
                    value: "restaurants",
                    sourceToolId: null,
                    updatedAt: "2026-11-25T09:00:00Z",
                  },
                  {
                    key: "years_in_business",
                    value: { min: 1, max: 3 },
                    sourceToolId: "beacon",
                    updatedAt: "2026-11-24T10:00:00Z",
                  },
                ],
                (id) => (id === "beacon" ? "Beacon" : null),
                "Africa/Lagos",
              )}
              onSave={async () => true}
              onRemove={async () => undefined}
            />
          </div>
          <ProfileList
            rows={[]}
            onSave={async () => true}
            onRemove={async () => undefined}
          />
        </div>
      </Block>

      <Block title="Credit and prefill cards">
        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          <ConfirmCard
            tool="startRun"
            toolName="Stellar"
            price={30}
            available={30}
            state="pending"
            onApprove={() => undefined}
            onDecline={() => undefined}
          />
          <ConfirmCard
            tool="startRun"
            toolName="Stellar"
            price={30}
            available={30}
            state="approved"
            onApprove={() => undefined}
            onDecline={() => undefined}
          />
          <StopCard
            heldAmount={30}
            state="pending"
            onApprove={() => undefined}
            onDecline={() => undefined}
          />
          <StopCard
            heldAmount={0}
            state="declined"
            onApprove={() => undefined}
            onDecline={() => undefined}
          />
          <ShortBalanceCard shortfall={30} guest packs={[]} />
          <ShortBalanceCard
            shortfall={30}
            guest={false}
            packs={coveringPacks(billingConfig.packs, 30)}
          />
          <ShortBalanceCard
            shortfall={30}
            guest={false}
            packs={coveringPacks(billingConfig.packs, 30)}
            buy={demoBuy}
            returnTo={null}
          />
          <CreditsBanner {...paymentBanner("pending")} />
          <CreditsBanner {...paymentBanner("failed")} />
          <CreditsBanner
            tone="warn"
            title={expiryBannerTitle}
            message={expiryBannerLine("12 March 2027", false)}
          />
          <CreditHistory
            entries={demoHistory}
            timeZone={billingConfig.chat.dayTimeZone}
            olderHref="/design"
            newestHref={null}
          />
          <PrefillCard
            title="From our chat"
            items={[
              {
                questionId: "stage",
                prompt: "What stage is your idea at?",
                label: "Just an idea",
              },
              {
                questionId: "customer",
                prompt: "Who is your customer?",
                label: "Small shop owners in Lagos",
              },
            ]}
            onAcceptAll={() => undefined}
            onEdit={() => undefined}
          />
          <PrefillCard
            title="What I already know"
            items={[
              {
                questionId: "business_name",
                prompt: "What is your business called?",
                label: "Ada Foods",
                source: "profile",
              },
              {
                questionId: "industry",
                prompt: "Which industry is your business in?",
                label: "Food & Beverage",
                source: "chat",
              },
            ]}
            onAcceptAll={() => undefined}
            onEdit={() => undefined}
          />
          <div className="flex items-start">
            <CreditChip initial={{ available: 30, held: 0 }} />
          </div>
        </div>
      </Block>

      <Block title="Next step and carried answers">
        <div className="grid gap-4 md:grid-cols-2">
          <NextStepCard step={NEXT_STEP} onStart={() => undefined} />
          <NextStepCard
            step={{
              ...NEXT_STEP,
              existing: {
                runId: "0193a000-0000-7000-8000-0000000000c2",
                status: "completed",
                conversationId: "0193a000-0000-7000-8000-0000000000c3",
              },
            }}
            onStart={() => undefined}
          />
          <PrefillCard
            title="What I already know"
            items={[
              {
                questionId: "business-name",
                prompt: "What is your business name?",
                label: "Ada Bakes",
                source: "chat",
              },
              {
                questionId: "core-problem-solved",
                prompt:
                  "In one clear sentence, what is the main problem your business solves?",
                label: "Fresh bread delivered to offices before 8am",
                source: "run",
                fromTool: "Stellar",
              },
            ]}
            onAcceptAll={() => undefined}
            onEdit={() => undefined}
          />
        </div>
      </Block>

      <Block title="Attached files">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col">
            <FileChips
              onRemove={() => undefined}
              files={[
                {
                  fileId: "0193a000-0000-7000-8000-0000000000f1",
                  name: "march-sales.csv",
                  size: 18_400,
                  state: "ready",
                },
                {
                  fileId: "0193a000-0000-7000-8000-0000000000f2",
                  name: "bank-statement.pdf",
                  size: 2_310_000,
                  state: "reading",
                },
                {
                  fileId: "0193a000-0000-7000-8000-0000000000f3",
                  name: "old-plan.pdf",
                  size: 940_000,
                  state: "failed",
                  reason: "password_protected",
                },
                {
                  fileId: "0193a000-0000-7000-8000-0000000000f4",
                  name: "shop-photo.jpg",
                  size: 510_000,
                  state: "missing",
                },
              ]}
            />
          </div>
          <PrefillCard
            title="From your file: march-sales.csv"
            items={[
              {
                questionId: "monthly-revenue",
                prompt: "What is your average monthly revenue?",
                label: "₦1,240,000",
                source: "file",
                fromFile: "march-sales.csv",
              },
            ]}
            onAcceptAll={() => undefined}
            onEdit={() => undefined}
          />
          {[
            fileNoticeCopy([
              {
                name: "old-plan.pdf",
                state: "failed",
                reason: "password_protected",
              },
            ]),
            fileNoticeCopy([{ name: "april-sales.csv", state: "limit" }]),
          ].map((notice) =>
            notice === null ? null : (
              <FileNoticeCard key={notice.title} notice={notice} />
            ),
          )}
        </div>
      </Block>

      <Block title="Limit notices">
        <div className="grid gap-4 md:grid-cols-2">
          {limitNoticeKinds.map((kind) => (
            <LimitNotice key={kind} id={kind} {...chatErrorCopy[kind]} />
          ))}
          <LimitNotice id="guest_limit" {...failureCopy.guest_limit} />
        </div>
      </Block>

      <Block title="Sign up prompts">
        <p className="text-sm text-muted-foreground">
          Guests only (spec 0009, AC-1): the save prompt under a ready report, a
          limit notice with Sign up beside Got it, and the guest short balance
          card. Each opens the auth dialog on sign up.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <div data-testid="save-prompt-demo">
            <SavePromptCard
              onSignUp={() => undefined}
              onDismiss={() => undefined}
            />
          </div>
          <ErrorCard
            kind="spend_cap"
            title={chatErrorCopy.runs_daily.title}
            message={chatErrorCopy.runs_daily.message}
            action={{ label: SIGN_UP_LABEL, onAction: () => undefined }}
            secondaryAction={{
              label: chatErrorCopy.runs_daily.actionLabel,
              onAction: () => undefined,
            }}
          />
          <ShortBalanceCard
            shortfall={30}
            guest
            packs={[]}
            onSignUp={() => undefined}
          />
        </div>
      </Block>

      <Block title="Strategy call card">
        <p className="text-sm text-muted-foreground">
          Spec 0016: offered (Book a time opens Calendly in a dialog), waiting
          for Calendly to confirm, booked, and canceled.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {(
            [
              { kind: "offered" },
              { kind: "waiting" },
              { kind: "booked", when: "Wed 2 Dec at 10:00 (Lagos time)" },
              { kind: "canceled" },
            ] as const
          ).map((view) => (
            <div key={view.kind} data-testid={`consultation-${view.kind}`}>
              <ConsultationCardView view={view} onBook={() => undefined} />
            </div>
          ))}
        </div>
      </Block>

      <Block title="Status line">
        <div className="rounded-xl border p-4">
          <StatusLine text="Scoring your answers…" />
        </div>
      </Block>
    </div>
  );
}
