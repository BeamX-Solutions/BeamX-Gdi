import { beforeEach, describe, expect, it, vi } from "vitest";

const { logEvent, checkBotId } = vi.hoisted(() => {
  process.env.SKIP_ENV_VALIDATION = "1";
  return { logEvent: vi.fn(), checkBotId: vi.fn() };
});

vi.mock("./log", () => ({ logEvent }));
vi.mock("botid/server", () => ({ checkBotId }));

const { isBot } = await import("./bot-check");

describe("isBot", () => {
  beforeEach(() => {
    logEvent.mockClear();
    checkBotId.mockReset();
  });

  it("refuses a bot verdict in block mode and logs it with the path", async () => {
    checkBotId.mockResolvedValueOnce({ isBot: true });
    expect(await isBot("/api/chat")).toBe(true);
    expect(logEvent).toHaveBeenCalledWith("bot_blocked", { path: "/api/chat" });
  });

  it("lets a bot verdict through in log mode, and logs it", async () => {
    checkBotId.mockResolvedValueOnce({ isBot: true });
    expect(await isBot("/api/account/email-check", "log")).toBe(false);
    expect(logEvent).toHaveBeenCalledWith("bot_allowed", {
      path: "/api/account/email-check",
    });
  });

  it("lets a human through without logging", async () => {
    checkBotId.mockResolvedValueOnce({ isBot: false });
    expect(await isBot("/api/chat")).toBe(false);
    expect(logEvent).not.toHaveBeenCalled();
  });

  it("fails open and logs when BotID itself fails, so the route never 500s", async () => {
    checkBotId.mockRejectedValueOnce(new Error("no OIDC token"));
    expect(await isBot("/api/chat")).toBe(false);
    expect(logEvent).toHaveBeenCalledWith("bot_check_failed", {
      path: "/api/chat",
    });
  });
});
