import { describe, expect, it } from "vitest";
import type { ExportRows } from "./export";
import { EXPORT_FORMAT, exportFileName, toExport } from "./export-shape";

const empty: ExportRows = {
  user: [],
  conversations: [],
  messages: [],
  runs: [],
  answers: [],
  reports: [],
  profile: [],
  creditAccount: [],
  ledger: [],
  holds: [],
  payments: [],
  consultations: [],
  policies: [],
  files: [],

  contact: [],

  lead: [],
  hub: [],
};

const at = new Date("2026-11-28T10:00:00.000Z");

describe("toExport (spec 0017, AC-7)", () => {
  it("nests messages under their chat and answers and the report under their run", () => {
    const out = toExport(
      {
        ...empty,
        user: [
          {
            email: "ada@example.com",
            name: "Ada",
            createdAt: new Date("2026-11-01T00:00:00.000Z"),
            isAnonymous: false,
          },
        ],
        conversations: [
          { id: "c1", title: "Idea", createdAt: "t0", lastMessageAt: "t1" },
          { id: "c2", title: null, createdAt: "t2", lastMessageAt: "t2" },
        ],
        messages: [
          {
            id: "m1",
            conversationId: "c1",
            role: "user",
            parts: [{ type: "text", text: "hi" }],
            createdAt: "t0",
          },
          {
            id: "m2",
            conversationId: "c1",
            role: "assistant",
            parts: [],
            createdAt: "t1",
          },
        ],
        runs: [
          {
            id: "r1",
            conversationId: "c1",
            toolId: "stellar",
            toolVersion: "1",
            status: "completed",
            scores: { total: 70 },
            createdAt: "t0",
            completedAt: "t1",
          },
        ],
        answers: [
          {
            runId: "r1",
            questionId: "q1",
            value: "Yes",
            source: "chat",
            fileId: null,
            updatedAt: "t0",
          },
        ],
        reports: [
          {
            runId: "r1",
            status: "ready",
            content: { blocks: [] },
            generatedAt: "t1",
          },
        ],
      } as ExportRows,
      at,
    );
    expect(out.format).toBe(EXPORT_FORMAT);
    expect(out.exportedAt).toBe("2026-11-28T10:00:00.000Z");
    expect(out.user).toEqual({
      email: "ada@example.com",
      name: "Ada",
      guest: false,
      createdAt: "2026-11-01T00:00:00.000Z",
    });
    expect(out.conversations[0]?.messages.map((m) => m.id)).toEqual([
      "m1",
      "m2",
    ]);
    expect(out.conversations[1]?.messages).toEqual([]);
    expect(out.runs[0]?.answers).toEqual([
      {
        questionId: "q1",
        value: "Yes",
        source: "chat",
        fileId: null,
        updatedAt: "t0",
      },
    ]);
    expect(out.runs[0]?.report).toEqual({
      status: "ready",
      content: { blocks: [] },
      generatedAt: "t1",
    });
  });

  it("hides a guest's placeholder email and name", () => {
    const out = toExport(
      {
        ...empty,
        user: [
          {
            email: "temp-123@anon.local",
            name: "Anonymous",
            createdAt: at,
            isAnonymous: true,
          },
        ],
      },
      at,
    );
    expect(out.user).toMatchObject({ email: null, name: null, guest: true });
  });

  it("shows payments in naira with no card or Paystack data", () => {
    const out = toExport(
      {
        ...empty,
        payments: [
          {
            credits: 100,
            amountKobo: 1_000_000,
            currency: "NGN",
            status: "succeeded",
            createdAt: "t0",
            paidAt: "t1",
          },
        ],
      } as ExportRows,
      at,
    );
    expect(out.payments).toEqual([
      {
        credits: 100,
        amount: 10_000,
        currency: "NGN",
        status: "succeeded",
        createdAt: "t0",
        paidAt: "t1",
      },
    ]);
  });

  it("fills empty sections for a user with nothing yet", () => {
    const out = toExport(empty, at);
    expect(out.user).toBeNull();
    expect(out.businessProfile).toBeNull();
    expect(out.credits).toEqual({
      balance: 0,
      held: 0,
      lastActivityAt: null,
      ledger: [],
      holds: [],
    });
    expect(out.policyAcceptances).toEqual([]);
  });

  it("lists the client's files with their text (spec 0019, AC-10)", () => {
    const out = toExport(
      {
        ...empty,
        files: [
          {
            id: "f1",
            conversationId: "c1",
            name: "sales.csv",
            contentType: "text/csv",
            sizeBytes: 120,
            status: "ready",
            extractedText: "| a |",
            createdAt: "t0",
          },
        ],
      },
      at,
    );
    expect(out.files).toEqual([
      {
        id: "f1",
        conversationId: "c1",
        name: "sales.csv",
        type: "text/csv",
        sizeBytes: 120,
        status: "ready",
        createdAt: "t0",
        text: "| a |",
      },
    ]);
    expect(JSON.stringify(out)).not.toContain("files/");
  });

  it("names the file by day", () => {
    expect(exportFileName("2026-11-28")).toBe("beamx-data-2026-11-28.json");
  });
});

describe("toExport contact and lead status (spec 0022, AC-20)", () => {
  it("says allowed and leaves the lead out when neither row exists", () => {
    const out = toExport(empty, at);
    expect(out.contact).toBe("allowed");
    expect("leadStatus" in out).toBe(false);
  });
  it("says opted out and includes the lead status and note when set", () => {
    const out = toExport(
      {
        ...empty,
        contact: [{ optedOutAt: "2026-12-18 10:00:00+00" }],
        lead: [
          {
            status: "contacted",
            note: "Called on Monday",
            updatedAt: "2026-12-18 11:00:00+00",
          },
        ],
      },
      at,
    );
    expect(out.contact).toBe("opted_out");
    expect(out).toMatchObject({
      leadStatus: { status: "contacted", note: "Called on Monday" },
    });
  });
});

describe("toExport, Hub link (spec 0023, AC-13)", () => {
  const at = new Date("2026-12-19T10:00:00Z");
  it("is null when the client was never sent to Hub", () => {
    expect(toExport(empty, at).hubLink).toBeNull();
  });
  it("holds Hub's client id, the outcome and when, never who sent it", () => {
    const out = toExport(
      {
        ...empty,
        hub: [
          {
            hubClientId: 12,
            outcome: "created",
            sentAt: "2026-12-19 09:00:00+00",
          },
        ],
      },
      at,
    );
    expect(out.hubLink).toEqual({
      hubClientId: 12,
      outcome: "created",
      sentAt: "2026-12-19 09:00:00+00",
    });
  });
});
