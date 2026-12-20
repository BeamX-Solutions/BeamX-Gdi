/**
 * Server only. Vercel BotID (spec 0007) for the chat route, the guest sign in and the
 * account POSTs. BotID runs only on Vercel (its client script is proxied there), so off
 * Vercel (`next dev`, the e2e `next start`) every request counts as human. Real
 * detection is checked on a Vercel deploy (#21).
 */
import { checkBotId } from "botid/server";
import { env } from "./env";
import { logEvent } from "./log";

/**
 * `block` refuses a bot verdict; `log` only records it and lets the request through.
 * BotID wrongly called real people bots (Brave with Shields on, 2026-12-20), so sign up,
 * sign in and the account routes use `log`: their email codes and rate limits still
 * stand. The chat route keeps `block`.
 */
export type BotMode = "block" | "log";

/**
 * True when the request must be refused as a bot. Every bot verdict is logged with its
 * path (`bot_blocked` or `bot_allowed`), never the IP or an email. Fails open: when BotID
 * itself fails (no OIDC token, the Vercel API down) the request counts as human and
 * `bot_check_failed` is logged, so an outage never locks real users out or turns into a
 * 500. The turn lock, limits and spend cap still apply.
 */
export const isBot = async (
  path: string,
  mode: BotMode = "block",
): Promise<boolean> => {
  try {
    const verdict = await checkBotId({
      developmentOptions: { isDevelopment: env.VERCEL !== "1" },
    });
    if (!verdict.isBot) return false;
    logEvent(mode === "block" ? "bot_blocked" : "bot_allowed", { path });
    return mode === "block";
  } catch {
    logEvent("bot_check_failed", { path });
    return false;
  }
};
