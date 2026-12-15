import { afterAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "../client";
import { newId } from "../id";
import { auditEvent, user } from "../schema";
import * as audit from "./audit";
import * as conversations from "./conversations";
import * as credits from "./credits";
import * as staff from "./staff";
import { linkGuest } from "./users";
import { guestTracker, unwrap } from "../test/helpers";

// Spec 0021: the staff console's queries and its audit trail.

const t = guestTracker();
const users: string[] = [];
afterAll(async () => {
  await db.delete(user).where(inArray(user.id, users));
  await t.cleanup();
  const ids = [...users];
  if (ids.length > 0) {
    await db.delete(auditEvent).where(inArray(auditEvent.actorUserId, ids));
    await db.delete(auditEvent).where(inArray(auditEvent.subjectUserId, ids));
  }
});

const account = async (name = "Client") => {
  const id = newId();
  users.push(id);
  await db.insert(user).values({
    id,
    name,
    email: `staff-${id}@test.beamx`,
    emailVerified: true,
    isAnonymous: false,
  });
  return id;
};

const rowsFor = async (subject: string) =>
  db
    .select()
    .from(auditEvent)
    .where(eq(auditEvent.subjectUserId, subject))
    .orderBy(auditEvent.at);

describe("searchClients (AC-2)", () => {
  it("matches the start of an email or name, case insensitive, accounts only", async () => {
    const tag = newId().slice(-8);
    const byName = await account(`Zed${tag} Okafor`);
    await credits.ensureAccount(byName, 30);
    const guest = await t.guest();
    await db
      .update(user)
      .set({ name: `Zed${tag} Guest` })
      .where(eq(user.id, guest));
    const hits = unwrap(await staff.searchClients(`zed${tag}`.toLowerCase()));
    expect(hits.items.map((h) => h.id)).toEqual([byName]);
    expect(hits.items[0]?.balance).toBe(30);
    const email = unwrap(
      await staff.searchClients(`staff-${byName.slice(0, 12)}`),
    );
    expect(email.items.map((h) => h.id)).toEqual([byName]);
  });

  it("treats % and _ literally", async () => {
    const hits = unwrap(await staff.searchClients("%%"));
    expect(
      hits.items.every(
        (h) => h.email.startsWith("%%") || h.name.startsWith("%%"),
      ),
    ).toBe(true);
  });

  it("refuses a bad cursor", async () => {
    expect(await staff.searchClients("ab", "nope")).toEqual({
      ok: false,
      error: { code: "invalid_cursor" },
    });
  });
});

describe("clientPage and clientRun (AC-3, AC-4, AC-6)", () => {
  it("reads the client and writes one staff_view_client row", async () => {
    const officer = await account("Staff");
    const client = await account();
    await credits.ensureAccount(client, 30);
    const page = unwrap(await staff.clientPage(officer, client, {}));
    expect(page.client.id).toBe(client);
    expect(page.account).toEqual({ balance: 30, held: 0 });
    const rows = await rowsFor(client);
    expect(rows.map((r) => [r.action, r.actorUserId])).toEqual([
      ["staff_view_client", officer],
    ]);
  });

  it("is not_found for a missing client and writes nothing", async () => {
    const officer = await account("Staff");
    const missing = newId();
    expect(await staff.clientPage(officer, missing, {})).toEqual({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await rowsFor(missing)).toEqual([]);
  });

  it("reads only a run of the client in the URL", async () => {
    const officer = await account("Staff");
    const client = await account();
    const other = await account();
    await credits.ensureAccount(client, 30);
    const conv = await conversations.create(client);
    const run = unwrap(
      await credits.startRunWithHold(client, conv.id, "stellar", "1", 10),
    );
    expect((await staff.clientRun(officer, other, run.run.id)).ok).toBe(false);
    expect(await rowsFor(other)).toEqual([]);
    const found = unwrap(await staff.clientRun(officer, client, run.run.id));
    expect(found.run.id).toBe(run.run.id);
    const rows = await rowsFor(client);
    expect(rows.map((r) => [r.action, r.targetId])).toEqual([
      ["staff_view_report", run.run.id],
    ]);
  });
});

describe("staffAdjust (AC-5, AC-6, AC-11)", () => {
  it("writes the ledger entry and its audit row together", async () => {
    const officer = await account("Staff");
    const client = await account();
    await credits.ensureAccount(client, 30);
    const key = newId();
    const input = {
      clientId: client,
      amount: 100,
      reason: "goodwill credit",
      staffUserId: officer,
      key,
    };
    const first = unwrap(await credits.staffAdjust(input));
    expect(first).toMatchObject({ replayed: false, summary: { balance: 130 } });
    const again = unwrap(await credits.staffAdjust(input));
    expect(again).toMatchObject({ replayed: true, summary: { balance: 130 } });
    const rows = await rowsFor(client);
    expect(rows.map((r) => [r.action, r.reason, r.details])).toEqual([
      [
        "staff_credit_adjust",
        "goodwill credit",
        { amount: 100, newBalance: 130 },
      ],
    ]);
    const ledger = await db.execute(sql`
      SELECT actor FROM credit_ledger WHERE user_id = ${client}::uuid AND kind = 'adjustment'
    `);
    expect(ledger.rows).toEqual([{ actor: officer }]);
  });

  it("two racing submits of one key save once", async () => {
    const officer = await account("Staff");
    const client = await account();
    await credits.ensureAccount(client, 30);
    const input = {
      clientId: client,
      amount: 5,
      reason: "racing double click",
      staffUserId: officer,
      key: newId(),
    };
    const results = await Promise.all([
      credits.staffAdjust(input),
      credits.staffAdjust(input),
    ]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await credits.getSummary(client)).toMatchObject({ balance: 35 });
    expect(await rowsFor(client)).toHaveLength(1);
  });

  it("refuses below what is held and writes no audit row", async () => {
    const officer = await account("Staff");
    const client = await account();
    await credits.ensureAccount(client, 30);
    const conv = await conversations.create(client);
    unwrap(await credits.startRunWithHold(client, conv.id, "stellar", "1", 20));
    expect(
      await credits.staffAdjust({
        clientId: client,
        amount: -11,
        reason: "too much removed",
        staffUserId: officer,
        key: newId(),
      }),
    ).toEqual({
      ok: false,
      error: { code: "would_go_below_held", balance: 30, held: 20 },
    });
    expect(await rowsFor(client)).toEqual([]);
  });
});

describe("audit (AC-1, AC-7, AC-8, AC-9)", () => {
  it("records a denied attempt at most once an hour", async () => {
    const visitor = await account();
    await audit.recordDenied(visitor);
    await audit.recordDenied(visitor);
    const rows = await db
      .select()
      .from(auditEvent)
      .where(eq(auditEvent.actorUserId, visitor));
    expect(rows.map((r) => r.action)).toEqual(["staff_denied"]);
  });

  it("writes a guest_link row with the link", async () => {
    const guest = await t.guest();
    const target = await account();
    await linkGuest(guest, target);
    const rows = await rowsFor(target);
    expect(rows.map((r) => [r.action, r.targetId])).toEqual([
      ["guest_link", guest],
    ]);
  });

  it("keeps rows after the account is deleted, and lists by subject", async () => {
    const officer = await account("Staff");
    const client = await account();
    unwrap(await staff.clientPage(officer, client, {}));
    await db.delete(user).where(eq(user.id, client));
    const listed = unwrap(await audit.list({ subject: client }));
    expect(listed.items.map((r) => r.action)).toEqual(["staff_view_client"]);
    expect(listed.next).toBeNull();
    await db.delete(auditEvent).where(eq(auditEvent.subjectUserId, client));
  });

  it("purges rows older than two years only", async () => {
    const subject = await account();
    await db.insert(auditEvent).values([
      {
        action: "staff_view_client",
        subjectUserId: subject,
        at: sql`now() - interval '2 years 1 day'` as unknown as string,
      },
      { action: "staff_view_client", subjectUserId: subject },
    ]);
    expect(await audit.purgeOld()).toBeGreaterThanOrEqual(1);
    expect(await rowsFor(subject)).toHaveLength(1);
  });

  it("refuses content in details", () => {
    expect(() =>
      audit.recordStatement({
        action: "staff_view_client",
        actorUserId: null,
        subjectUserId: null,
        details: { message: "hello" },
      }),
    ).toThrow();
  });
});
