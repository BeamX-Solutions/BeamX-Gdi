import { afterAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../client";
import { newId } from "../id";
import {
  aiUsage,
  auditEvent,
  consultation,
  contactPreference,
  creditLedger,
  leadStatus,
  payment,
  policyAcceptance,
  toolRun,
  toolRunAnswer,
  user,
} from "../schema";
import * as consultationsQ from "./consultations";
import * as contactQ from "./contact";
import * as conversations from "./conversations";
import * as exportQ from "./export";
import type { LeadFilters } from "./lead-filters";
import * as leads from "./leads";
import { readOverview } from "./overview";
import { periodBounds, topStops } from "./overview-math";
import { unwrap } from "../test/helpers";

// Spec 0022: the leads list, the lead status writes and the overview's numbers.

const users: string[] = [];
const payments: string[] = [];
const usages: string[] = [];
afterAll(async () => {
  if (payments.length > 0)
    await db.delete(payment).where(inArray(payment.id, payments));
  if (usages.length > 0)
    await db.delete(aiUsage).where(inArray(aiUsage.id, usages));
  if (users.length > 0) {
    await db.delete(auditEvent).where(inArray(auditEvent.actorUserId, users));
    await db.delete(auditEvent).where(inArray(auditEvent.subjectUserId, users));
    await db.delete(user).where(inArray(user.id, users));
  }
});

const tag = newId().slice(-8);
const PRIVACY = "2026-12-18";

const person = async (
  opts: {
    readonly domain?: string;
    readonly guest?: boolean;
    readonly createdAt?: string;
  } = {},
) => {
  const id = newId();
  users.push(id);
  await db.insert(user).values({
    id,
    name: `Lead ${tag}`,
    email: `lead-${id}@${opts.domain ?? "test.beamx"}`,
    emailVerified: true,
    isAnonymous: opts.guest ?? false,
    ...(opts.createdAt ? { createdAt: new Date(opts.createdAt) } : {}),
  });
  return id;
};

const acceptPrivacy = (userId: string) =>
  db
    .insert(policyAcceptance)
    .values({ userId, policy: "privacy", version: PRIVACY });

const run = async (
  userId: string,
  toolId: string,
  scores: unknown,
  completedAt: string,
) => {
  const id = newId();
  await db.insert(toolRun).values({
    id,
    userId,
    toolId,
    toolVersion: toolId === "beacon" ? "2" : "1",
    status: "completed",
    scores,
    completedAt,
    createdAt: completedAt,
  });
  return id;
};

const beaconScores = (weakest: number) => ({
  total: 60,
  categories: {
    financial_health: { name: "Financial Health", percentage: 80 },
    customer_strength: { name: "Customer Strength", percentage: weakest },
  },
});

const scope = {
  staffEmails: [] as string[],
  excludedDomains: [`excl-${tag}.beamx`],
  privacyVersion: PRIVACY,
};

const ids = (rows: readonly leads.LeadRow[]) =>
  new Set(rows.map((r) => r.userId));

const filters = (f: Partial<LeadFilters> = {}): LeadFilters => ({
  tab: "prospects",
  tool: "any",
  status: "any",
  period: "all",
  ...f,
});

describe("leads membership (AC-10, AC-13)", () => {
  it("lists latest Red or Yellow Stellar and weak Beacon prospects, once privacy is accepted", async () => {
    const staffer = await person();
    const red = await person();
    await acceptPrivacy(red);
    await run(
      red,
      "stellar",
      { level: "red", score: 30 },
      "2026-12-10 10:00:00+00",
    );

    const weak = await person();
    await acceptPrivacy(weak);
    await run(weak, "beacon", beaconScores(40), "2026-12-11 10:00:00+00");

    const noConsent = await person();
    await run(
      noConsent,
      "stellar",
      { level: "yellow", score: 50 },
      "2026-12-10 10:00:00+00",
    );

    const recovered = await person();
    await acceptPrivacy(recovered);
    await run(
      recovered,
      "stellar",
      { level: "red", score: 20 },
      "2026-12-01 10:00:00+00",
    );
    await run(
      recovered,
      "stellar",
      { level: "green", score: 80 },
      "2026-12-09 10:00:00+00",
    );

    const optedOut = await person();
    await acceptPrivacy(optedOut);
    await run(
      optedOut,
      "stellar",
      { level: "red", score: 30 },
      "2026-12-10 10:00:00+00",
    );
    await db.insert(contactPreference).values({ userId: optedOut });

    const excluded = await person({ domain: `excl-${tag}.beamx` });
    await acceptPrivacy(excluded);
    await run(
      excluded,
      "stellar",
      { level: "red", score: 30 },
      "2026-12-10 10:00:00+00",
    );

    const strong = await person();
    await acceptPrivacy(strong);
    await run(strong, "beacon", beaconScores(55), "2026-12-11 10:00:00+00");

    const found = ids(await leads.leadsExport(staffer, filters(), scope));
    expect(found.has(red)).toBe(true);
    expect(found.has(weak)).toBe(true);
    for (const out of [noConsent, recovered, optedOut, excluded, strong])
      expect(found.has(out)).toBe(false);

    const beaconOnly = ids(
      await leads.leadsExport(staffer, filters({ tool: "beacon" }), scope),
    );
    expect(beaconOnly.has(weak)).toBe(true);
    expect(beaconOnly.has(red)).toBe(false);

    const audit = await db
      .select()
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.actorUserId, staffer),
          eq(auditEvent.action, "staff_export_leads"),
        ),
      );
    expect(audit).toHaveLength(2);
    expect(audit[0]?.details).toMatchObject({ tab: "prospects" });
  });

  it("puts a client who opened or booked a call in Asked, not Prospects", async () => {
    const staffer = await person();
    const asker = await person();
    await acceptPrivacy(asker);
    await run(
      asker,
      "stellar",
      { level: "red", score: 30 },
      "2026-12-10 10:00:00+00",
    );
    const conv = await conversations.create(asker);
    await db.insert(consultation).values({
      userId: asker,
      conversationId: conv.id,
      openedAt: "2026-12-12 09:00:00+00",
    });
    const guest = await person({ guest: true });
    const guestConv = await conversations.create(guest);
    await db.insert(consultation).values({
      userId: guest,
      conversationId: guestConv.id,
      openedAt: "2026-12-12 09:00:00+00",
    });

    const asked = await leads.leadsExport(
      staffer,
      filters({ tab: "asked" }),
      scope,
    );
    const row = asked.find((r) => r.userId === asker);
    expect(row?.call).toEqual({ kind: "opened", openedAt: expect.any(String) });
    expect(row?.report?.toolId).toBe("stellar");
    expect(ids(asked).has(guest)).toBe(false);
    const prospects = ids(await leads.leadsExport(staffer, filters(), scope));
    expect(prospects.has(asker)).toBe(false);
  });

  it("writes a staff_view_leads row with each page and pages by cursor", async () => {
    const staffer = await person();
    const page = unwrap(
      await leads.leadsPage(staffer, filters(), scope, undefined),
    );
    expect(page.items.length).toBeLessThanOrEqual(leads.LEADS_PAGE);
    const views = await db
      .select()
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.actorUserId, staffer),
          eq(auditEvent.action, "staff_view_leads"),
        ),
      );
    expect(views).toHaveLength(1);
    expect(await leads.leadsPage(staffer, filters(), scope, "nope")).toEqual({
      ok: false,
      error: { code: "invalid_cursor" },
    });
  });
});

describe("setLeadStatus (AC-14)", () => {
  it("audits a change once, skips a repeat, and deletes on New", async () => {
    const staffer = await person();
    const client = await person();
    const set = (status: leads.SetLeadInput["status"], note: string | null) =>
      leads.setLeadStatus(staffer, { clientId: client, status, note });
    const updates = () =>
      db
        .select({ details: auditEvent.details })
        .from(auditEvent)
        .where(
          and(
            eq(auditEvent.subjectUserId, client),
            eq(auditEvent.action, "staff_lead_update"),
          ),
        );

    expect(unwrap(await set("contacted", "Called on Monday"))).toEqual({
      changed: true,
    });
    expect(unwrap(await set("contacted", "Called on Monday"))).toEqual({
      changed: false,
    });
    expect(unwrap(await set("won", "Called on Monday"))).toEqual({
      changed: true,
    });
    expect(await set("new", "a note")).toEqual({
      ok: false,
      error: { code: "note_needs_status" },
    });
    expect(unwrap(await set("new", null))).toEqual({ changed: true });
    expect(
      await db.select().from(leadStatus).where(eq(leadStatus.userId, client)),
    ).toHaveLength(0);
    expect((await updates()).map((u) => u.details)).toEqual(
      expect.arrayContaining([
        { status: "contacted" },
        { status: "won" },
        { status: "new" },
      ]),
    );
    expect(await updates()).toHaveLength(3);
  });
});

describe("readOverview (AC-2, AC-4 to AC-7)", () => {
  // A week in 2001 that no other test writes to, so the totals are exact.
  const bounds = periodBounds("2001-01-10", 7);
  const at = (day: string) => `2001-01-${day} 12:00:00+00`;

  it("counts accounts, runs, money and stopping questions, leaving staff out", async () => {
    const staffEmail = `boss-${tag}@test.beamx`;
    const client = await person({ createdAt: "2001-01-05T12:00:00Z" });
    await person({ guest: true, createdAt: "2001-01-06T12:00:00Z" });
    const staffer = newId();
    users.push(staffer);
    await db.insert(user).values({
      id: staffer,
      name: "Boss",
      email: staffEmail,
      emailVerified: true,
      isAnonymous: false,
      createdAt: new Date("2001-01-05T12:00:00Z"),
    });

    const stellarRun = await run(
      client,
      "stellar",
      { level: "green", score: 80 },
      at("06"),
    );
    const abandoned = newId();
    const stale = newId();
    await db.insert(toolRun).values([
      {
        id: abandoned,
        userId: client,
        toolId: "beacon",
        toolVersion: "2",
        status: "abandoned",
        createdAt: at("07"),
        updatedAt: at("07"),
      },
      {
        id: stale,
        userId: client,
        toolId: "beacon",
        toolVersion: "2",
        status: "in_progress",
        createdAt: at("07"),
        updatedAt: at("07"),
      },
      {
        id: newId(),
        userId: staffer,
        toolId: "beacon",
        toolVersion: "2",
        status: "abandoned",
        createdAt: at("07"),
        updatedAt: at("07"),
      },
    ]);
    await db.insert(toolRunAnswer).values([
      {
        runId: abandoned,
        questionId: "first_q",
        value: "a",
        source: "client",
        createdAt: "2001-01-07 12:00:01+00",
        updatedAt: at("07"),
      },
      {
        runId: abandoned,
        questionId: "third_q",
        value: "c",
        source: "chat",
        createdAt: "2001-01-07 12:00:03+00",
        updatedAt: at("07"),
      },
      {
        runId: abandoned,
        questionId: "prefilled",
        value: "p",
        source: "profile",
        createdAt: "2001-01-07 12:00:05+00",
        updatedAt: at("07"),
      },
      {
        runId: stale,
        questionId: "prefilled",
        value: "p",
        source: "profile",
        createdAt: at("07"),
        updatedAt: at("07"),
      },
    ]);

    const pay = (
      userId: string | null,
      kobo: number,
      status: "succeeded" | "failed",
    ) => {
      const id = newId();
      payments.push(id);
      return {
        id,
        userId,
        packId: "test",
        credits: 50,
        amountKobo: kobo,
        status,
        paidAt: status === "succeeded" ? at("06") : null,
        createdAt: at("06"),
      };
    };
    await db
      .insert(payment)
      .values([
        pay(client, 500_000, "succeeded"),
        pay(client, 900_000, "failed"),
        pay(null, 100_000, "succeeded"),
        pay(staffer, 700_000, "succeeded"),
      ]);

    const entry = (
      userId: string,
      kind: "purchase" | "run_charge" | "chat_charge" | "adjustment",
      amount: number,
      runId: string | null = null,
    ) => ({
      userId,
      kind,
      amount,
      balanceAfter: 100,
      runId,
      idempotencyKey: `test:${newId()}`,
      createdAt: at("06"),
    });
    await db
      .insert(creditLedger)
      .values([
        entry(client, "purchase", 50),
        entry(client, "run_charge", -30, stellarRun),
        entry(client, "chat_charge", -10),
        entry(client, "adjustment", -5),
        entry(staffer, "chat_charge", -99),
      ]);

    const use = (userId: string | null, runId: string | null, cost: string) => {
      const id = newId();
      usages.push(id);
      return {
        id,
        userId,
        runId,
        purpose: "chat" as const,
        model: "test",
        costUsd: cost,
        createdAt: at("06"),
      };
    };
    await db
      .insert(aiUsage)
      .values([
        use(client, stellarRun, "0.100000"),
        use(client, null, "0.050000"),
        use(staffer, null, "9.000000"),
      ]);

    const o = await readOverview(bounds, {
      staffEmails: [staffEmail],
      excludedDomains: [],
    });
    expect(o.newAccounts.cur).toBe(1);
    expect(o.guestsKept.cur).toBe(1);
    expect(o.cashKobo).toEqual({ cur: 600_000, prev: 0 });
    expect(o.creditsSold.cur).toBe(50);
    expect(o.creditsUsed.cur).toBe(40);
    expect(o.aiUsd.cur).toBeCloseTo(0.15, 6);
    expect(o.perTool.get("stellar")).toEqual({ creditsUsed: 30, aiUsd: 0.1 });
    expect(o.perTool.get("chat")).toEqual({ creditsUsed: 10, aiUsd: 0.05 });
    const beacon = o.tools.find((t) => t.toolId === "beacon");
    expect(beacon?.started.cur).toBe(2);
    expect(beacon?.completed.cur).toBe(0);
    expect(o.tools.find((t) => t.toolId === "stellar")?.completed.cur).toBe(1);
    expect(topStops(o.stops.cur, "beacon", () => null)).toEqual([
      { label: "Stopped after: third_q", runs: 1 },
      { label: "Stopped before the first question", runs: 1 },
    ]);
    const day = o.days.find((d) => d.day === "2001-01-06");
    expect(day).toEqual({
      day: "2001-01-06",
      cashKobo: 600_000,
      creditsUsed: 40,
      aiUsd: 0.15,
    });
  });
});

describe("consultations.markOpened (AC-17)", () => {
  it("keeps the first open for the owner and refuses anyone else", async () => {
    const owner = await person();
    const stranger = await person();
    const conv = await conversations.create(owner);
    const [row] = await db
      .insert(consultation)
      .values({ userId: owner, conversationId: conv.id, status: "canceled" })
      .returning({ id: consultation.id });
    const id = row!.id;
    const openedAt = async () =>
      (
        await db
          .select({ at: consultation.openedAt })
          .from(consultation)
          .where(eq(consultation.id, id))
      )[0]?.at;

    expect(await consultationsQ.markOpened(stranger, id)).toBe(false);
    expect(await openedAt()).toBeNull();
    expect(await consultationsQ.markOpened(owner, id)).toBe(true);
    const first = await openedAt();
    expect(first).not.toBeNull();
    expect(await consultationsQ.markOpened(owner, id)).toBe(true);
    expect(await openedAt()).toBe(first);
  });
});

describe("contact.setAllowed and the data export (AC-18, AC-20)", () => {
  it("writes the opt out once, deletes it on, and the export says which", async () => {
    const client = await person();
    await contactQ.setAllowed(client, false);
    await contactQ.setAllowed(client, false);
    expect(
      await db
        .select()
        .from(contactPreference)
        .where(eq(contactPreference.userId, client)),
    ).toHaveLength(1);
    expect(await contactQ.allowed(client)).toBe(false);
    const off = await exportQ.readAll(client);
    expect(off.contact).toHaveLength(1);

    await contactQ.setAllowed(client, true);
    expect(await contactQ.allowed(client)).toBe(true);
    expect((await exportQ.readAll(client)).contact).toHaveLength(0);
  });
});
