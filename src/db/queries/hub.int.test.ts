import { afterAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../client";
import { newId } from "../id";
import {
  auditEvent,
  contactPreference,
  hubLink,
  leadStatus,
  toolRun,
  user,
} from "../schema";
import * as exportQ from "./export";
import * as hub from "./hub";

// Spec 0023: the reads behind Send to Hub, the link and its audit row, and the export.

const users: string[] = [];
afterAll(async () => {
  if (users.length > 0) {
    await db.delete(auditEvent).where(inArray(auditEvent.actorUserId, users));
    await db.delete(auditEvent).where(inArray(auditEvent.subjectUserId, users));
    await db.delete(user).where(inArray(user.id, users));
  }
});

const person = async (opts: { readonly guest?: boolean } = {}) => {
  const id = newId();
  users.push(id);
  await db.insert(user).values({
    id,
    name: "Ada",
    email: `hub-${id}@test.beamx`,
    emailVerified: true,
    isAnonymous: opts.guest ?? false,
  });
  return id;
};

const run = (
  userId: string,
  toolId: string,
  scores: unknown,
  completedAt: string,
) =>
  db.insert(toolRun).values({
    id: newId(),
    userId,
    toolId,
    toolVersion: toolId === "beacon" ? "2" : "1",
    status: "completed",
    scores,
    completedAt,
    createdAt: completedAt,
  });

const audits = (subject: string) =>
  db
    .select()
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.subjectUserId, subject),
        eq(auditEvent.action, "staff_send_to_hub"),
      ),
    );

describe("hubContext", () => {
  it("reads the status, contact choice, link and newest report per tool (covers: AC-1, AC-2, AC-5)", async () => {
    const id = await person();
    await db.insert(leadStatus).values({ userId: id, status: "won" });
    await db.insert(contactPreference).values({ userId: id });
    await run(id, "stellar", { level: "red" }, "2026-12-01 09:00:00+00");
    await run(id, "stellar", { level: "yellow" }, "2026-12-10 09:00:00+00");
    await run(id, "beacon", { total: 40 }, "2026-12-05 09:00:00+00");
    const ctx = await hub.hubContext(id);
    expect(ctx).toMatchObject({
      userId: id,
      status: "won",
      contactOff: true,
      link: null,
    });
    expect(ctx?.reports.map((r) => [r.toolId, r.scores])).toEqual([
      ["stellar", { level: "yellow" }],
      ["beacon", { total: 40 }],
    ]);
  });

  it("returns null for a guest or an unknown id (covers: AC-11)", async () => {
    expect(await hub.hubContext(await person({ guest: true }))).toBeNull();
    expect(await hub.hubContext(newId())).toBeNull();
  });
});

describe("recordLink", () => {
  it("writes the link and one audit row; a second record writes neither (covers: AC-9)", async () => {
    const staff = await person();
    const id = await person();
    expect(await hub.recordLink(staff, id, 12, "created")).toEqual({
      inserted: true,
    });
    expect(await hub.recordLink(staff, id, 99, "linked")).toEqual({
      inserted: false,
    });
    const [link] = await db
      .select()
      .from(hubLink)
      .where(eq(hubLink.userId, id));
    expect(link).toMatchObject({
      hubClientId: 12,
      outcome: "created",
      sentByUserId: staff,
    });
    const rows = await audits(id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorUserId: staff,
      details: { hubClientId: 12, outcome: "created" },
    });
    expect((await hub.hubContext(id))?.link).toMatchObject({
      hubClientId: 12,
      outcome: "created",
    });
  });

  it("never links a guest (covers: AC-11)", async () => {
    const staff = await person();
    const guest = await person({ guest: true });
    expect(await hub.recordLink(staff, guest, 5, "created")).toEqual({
      inserted: false,
    });
    expect(await audits(guest)).toHaveLength(0);
  });

  it("keeps the link when the staff member is deleted, with no sender (covers: AC-13)", async () => {
    const staff = await person();
    const id = await person();
    await hub.recordLink(staff, id, 7, "linked");
    await db.delete(user).where(eq(user.id, staff));
    const [link] = await db
      .select()
      .from(hubLink)
      .where(eq(hubLink.userId, id));
    expect(link?.sentByUserId).toBeNull();
  });

  it("is deleted with the client (covers: AC-13)", async () => {
    const staff = await person();
    const id = await person();
    await hub.recordLink(staff, id, 8, "created");
    await db.delete(user).where(eq(user.id, id));
    expect(
      await db.select().from(hubLink).where(eq(hubLink.userId, id)),
    ).toHaveLength(0);
  });
});

describe("Download my data", () => {
  it("includes the Hub link when there is one (covers: AC-13)", async () => {
    const staff = await person();
    const id = await person();
    expect((await exportQ.readAll(id)).hub).toEqual([]);
    await hub.recordLink(staff, id, 21, "linked");
    const [row] = (await exportQ.readAll(id)).hub;
    expect(row).toMatchObject({ hubClientId: 21, outcome: "linked" });
  });
});
