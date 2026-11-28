import { NextResponse, type NextRequest } from "next/server";

/**
 * Better Auth's session cookie, plain on HTTP and with the `__Secure-` prefix on HTTPS.
 * Kept here, not imported from `src/auth/`, so the Proxy stays a tiny module.
 */
const SESSION_COOKIES = [
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
] as const;

/** Whether any of these cookie names is a Better Auth session cookie. Pure. */
export const hasSessionCookie = (names: readonly string[]): boolean =>
  names.some((name) => SESSION_COOKIES.some((c) => c === name));

/**
 * `/` for a first time visitor (spec 0018, AC-1): with no session cookie it shows the
 * static landing page at `/welcome`; with one it serves the workspace unchanged. The
 * optimistic check reads the cookie only, no DB and no session lookup. A stale cookie
 * still gets the workspace, which handles an ended session itself.
 */
export function proxy(request: NextRequest) {
  const names = request.cookies.getAll().map((c) => c.name);
  if (hasSessionCookie(names)) return NextResponse.next();
  return NextResponse.rewrite(new URL("/welcome", request.url));
}

export const config = { matcher: "/" };
