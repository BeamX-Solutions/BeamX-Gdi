import { describe, expect, it } from "vitest";
import { SIGN_IN_HREF, authScreenFromUrl, withoutAuthParam } from "./auth-link";

const base = "https://app.example.com";

describe("auth link (spec 0018, AC-4)", () => {
  it("Sign in points at the empty chat with the sign in screen", () => {
    expect(SIGN_IN_HREF).toBe("/new?auth=sign-in");
    expect(authScreenFromUrl(base + SIGN_IN_HREF)).toBe("sign-in");
  });

  it("reads sign up too, and nothing for any other value", () => {
    expect(authScreenFromUrl(`${base}/new?auth=sign-up`)).toBe("sign-up");
    expect(authScreenFromUrl(`${base}/new`)).toBeNull();
    expect(authScreenFromUrl(`${base}/new?auth=admin`)).toBeNull();
    expect(authScreenFromUrl(`${base}/new?auth=`)).toBeNull();
  });

  it("drops only the auth value from the URL", () => {
    expect(withoutAuthParam(`${base}/new?auth=sign-in`)).toBe(`${base}/new`);
    expect(withoutAuthParam(`${base}/new?auth=sign-in&payment=failed`)).toBe(
      `${base}/new?payment=failed`,
    );
  });
});
