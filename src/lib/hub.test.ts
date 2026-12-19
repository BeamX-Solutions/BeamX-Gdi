import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  HUB_NAME_MAX,
  HUB_NOTES_MAX,
  hubClientUrl,
  hubErrorForStatus,
  hubPayload,
  sendToHub,
  signHubRequest,
  type HubPayloadInput,
} from "./hub";

// Spec 0023: what Lens sends to Hub, how it signs it, and how Hub's answers map.

vi.hoisted(() => {
  process.env.SKIP_ENV_VALIDATION = "1";
});

const SECRET = "s".repeat(40);
const NOW = new Date("2026-12-19T23:30:00Z"); // 00:30 on 20 December in Lagos

const input = (over: Partial<HubPayloadInput> = {}): HubPayloadInput => ({
  clientId: "0193b6a2-0000-7000-8000-000000000002",
  email: "  Ada@AdaBakery.NG ",
  name: " Ada Obi ",
  businessName: "Ada Bakery",
  reports: [
    {
      tool: "Beacon",
      score: 42,
      verdict: "Marketing 30%",
      completedAt: "2026-12-18 09:00:00+00",
    },
    {
      tool: "Stellar",
      score: 60,
      verdict: "Yellow",
      completedAt: "2026-12-10T08:00:00.000Z",
    },
  ],
  staffEmail: "boss@beamx.com",
  appUrl: "https://lens.example.test/",
  now: NOW,
  ...over,
});

describe("hubPayload", () => {
  it("takes the business name, trims the contact and lowercases the email (covers: AC-4)", () => {
    const p = hubPayload(input());
    expect(p).toMatchObject({
      lensUserId: "0193b6a2-0000-7000-8000-000000000002",
      name: "Ada Bakery",
      contactName: "Ada Obi",
      contactEmail: "ada@adabakery.ng",
      sentBy: "boss@beamx.com",
    });
  });

  it("falls back to the account name, then the email, when the business name is empty (covers: AC-4)", () => {
    expect(hubPayload(input({ businessName: "  " })).name).toBe("Ada Obi");
    expect(hubPayload(input({ businessName: "", name: " " })).name).toBe(
      "Ada@AdaBakery.NG",
    );
    expect(hubPayload(input({ name: null })).contactName).toBeNull();
  });

  it("cuts the name to 200 characters (covers: AC-4)", () => {
    expect(
      hubPayload(input({ businessName: "b".repeat(300) })).name,
    ).toHaveLength(HUB_NAME_MAX);
  });

  it("writes the sender, one line per report with Lagos days, and the Lens link (covers: AC-5)", () => {
    expect(hubPayload(input()).notes).toBe(
      [
        "From BeamX Lens, sent by boss@beamx.com on 2026-12-20.",
        "Beacon 42/100, Marketing 30% (2026-12-18)",
        "Stellar 60/100, Yellow (2026-12-10)",
        "Lens client page: https://lens.example.test/staff/clients/0193b6a2-0000-7000-8000-000000000002",
      ].join("\n"),
    );
  });

  it("says No report yet without reports, and leaves out a blank verdict (covers: AC-5)", () => {
    expect(hubPayload(input({ reports: [] })).notes.split("\n")[1]).toBe(
      "No report yet",
    );
    const line = hubPayload(
      input({
        reports: [
          {
            tool: "Luna",
            score: 70,
            verdict: "",
            completedAt: "2026-12-18 09:00:00+00",
          },
        ],
      }),
    ).notes.split("\n")[1];
    expect(line).toBe("Luna 70/100 (2026-12-18)");
  });

  it("cuts the notes to 4,000 characters (covers: AC-5)", () => {
    const many = Array.from({ length: 200 }, (_, i) => ({
      tool: `Tool ${i}`,
      score: 50,
      verdict: "v".repeat(30),
      completedAt: "2026-12-18 09:00:00+00",
    }));
    expect(hubPayload(input({ reports: many })).notes).toHaveLength(
      HUB_NOTES_MAX,
    );
  });
});

describe("signHubRequest", () => {
  it("signs '<timestamp>.<body>' as v1=<hex HMAC SHA-256> (covers: AC-6)", () => {
    const body = '{"a":1}';
    const { timestamp, signature } = signHubRequest(
      body,
      SECRET,
      1_766_000_000,
    );
    expect(timestamp).toBe("1766000000");
    expect(signature).toBe(
      `v1=${createHmac("sha256", SECRET).update(`1766000000.${body}`).digest("hex")}`,
    );
  });

  it("gives a different signature when the body changes by one space (covers: AC-6)", () => {
    const a = signHubRequest('{"a":1}', SECRET, 1).signature;
    const b = signHubRequest('{"a": 1}', SECRET, 1).signature;
    expect(a).not.toBe(b);
  });
});

describe("hubErrorForStatus", () => {
  it.each([
    [401, "hub_keys"],
    [503, "hub_not_ready"],
    [413, "hub_rejected"],
    [422, "hub_rejected"],
    [429, "hub_unreachable"],
    [500, "hub_unreachable"],
  ] as const)("maps %i to %s (covers: AC-10)", (status, code) => {
    expect(hubErrorForStatus(status)).toBe(code);
  });
});

describe("hubClientUrl", () => {
  it("drops a trailing slash (covers: AC-9)", () => {
    expect(hubClientUrl("https://hub.example.test/", 12)).toBe(
      "https://hub.example.test/team/clients/12",
    );
  });
});

describe("sendToHub", () => {
  const payload = hubPayload(input());
  const config = { url: "https://hub.example.test/", secret: SECRET };
  const reply = (status: number, body: unknown) =>
    vi.fn<typeof fetch>(async () => Response.json(body, { status }));

  it("POSTs the exact string it signed, with both headers (covers: AC-6)", async () => {
    const fetchImpl = reply(201, { clientId: 7, outcome: "created" });
    const result = await sendToHub(payload, config, fetchImpl, NOW);
    expect(result).toEqual({
      ok: true,
      value: { clientId: 7, outcome: "created" },
    });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://hub.example.test/api/lens/clients");
    const headers = new Headers(init?.headers);
    const body = String(init?.body);
    expect(body).toBe(JSON.stringify(payload));
    expect(headers.get("x-lens-signature")).toBe(
      signHubRequest(body, SECRET, Math.floor(NOW.getTime() / 1000)).signature,
    );
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("accepts a linked 200 (covers: AC-8, AC-9)", async () => {
    const result = await sendToHub(
      payload,
      config,
      reply(200, { clientId: 3, outcome: "linked" }),
    );
    expect(result).toEqual({
      ok: true,
      value: { clientId: 3, outcome: "linked" },
    });
  });

  it("maps a refusal to its code with Hub's status (covers: AC-10)", async () => {
    expect(
      await sendToHub(payload, config, reply(401, { error: "bad_signature" })),
    ).toEqual({ ok: false, error: { code: "hub_keys", status: 401 } });
  });

  it("treats a network error or a timeout as unreachable (covers: AC-10)", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new DOMException("timed out", "TimeoutError");
    });
    expect(await sendToHub(payload, config, fetchImpl)).toEqual({
      ok: false,
      error: { code: "hub_unreachable", status: null },
    });
  });

  it("treats a reply that is not the expected shape as unreachable (covers: AC-10)", async () => {
    expect(await sendToHub(payload, config, reply(201, { id: "7" }))).toEqual({
      ok: false,
      error: { code: "hub_unreachable", status: 201 },
    });
  });
});
