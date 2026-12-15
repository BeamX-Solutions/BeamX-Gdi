import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, hasSessionCookie, proxy } from "./proxy";

const request = (cookie?: string, path = "/") =>
  new NextRequest(`https://app.example.com${path}`, {
    headers: cookie === undefined ? {} : { cookie },
  });

/** Where a rewrite points, or null when the request passes through. */
const rewriteOf = (res: Response): string | null =>
  res.headers.get("x-middleware-rewrite");

describe("hasSessionCookie", () => {
  it("finds the plain and the secure session cookie", () => {
    expect(hasSessionCookie(["better-auth.session_token"])).toBe(true);
    expect(hasSessionCookie(["a", "__Secure-better-auth.session_token"])).toBe(
      true,
    );
  });

  it("ignores other Better Auth cookies and look alikes", () => {
    expect(hasSessionCookie([])).toBe(false);
    expect(
      hasSessionCookie([
        "better-auth.session_data",
        "better-auth.session_token_x",
        "session_token",
      ]),
    ).toBe(false);
  });
});

describe("proxy (spec 0018, AC-1)", () => {
  it("rewrites a visitor with no session to the landing page", () => {
    const rewrite = rewriteOf(proxy(request()));
    expect(rewrite).not.toBeNull();
    expect(new URL(rewrite ?? "").pathname).toBe("/welcome");
  });

  it("rewrites when only unrelated cookies are present", () => {
    expect(rewriteOf(proxy(request("theme=dark; other=1")))).not.toBeNull();
  });

  it("serves the workspace when a session cookie is present", () => {
    for (const cookie of [
      "better-auth.session_token=abc.def",
      "__Secure-better-auth.session_token=abc.def; theme=dark",
    ]) {
      const res = proxy(request(cookie));
      expect(rewriteOf(res)).toBeNull();
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
  });

  it("runs on / and the staff console only", () => {
    expect(config.matcher).toEqual(["/", "/staff", "/staff/:path*"]);
  });
});

describe("proxy, staff console (spec 0021, AC-1)", () => {
  it("answers a signed out visitor with a real 404", () => {
    for (const path of ["/staff", "/staff/clients/x", "/staff/audit"]) {
      const res = proxy(request(undefined, path));
      expect(res.status).toBe(404);
      expect(new URL(rewriteOf(res) ?? "").pathname).toBe("/404");
    }
  });

  it("lets a signed in visitor through to the staff check", () => {
    const res = proxy(request("better-auth.session_token=abc.def", "/staff"));
    expect(rewriteOf(res)).toBeNull();
  });
});
