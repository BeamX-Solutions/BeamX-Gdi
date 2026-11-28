import type { AuthScreen } from "./auth-open-context";

/** The query key that opens the auth dialog when the chat loads (spec 0018, AC-4). */
const AUTH_PARAM = "auth";

/** The landing page's Sign in: the empty chat with the dialog open on Sign in. */
export const SIGN_IN_HREF = `/new?${AUTH_PARAM}=sign-in`;

/** The screen a URL asks the dialog to open on, or null. Pure. */
export const authScreenFromUrl = (href: string): AuthScreen | null => {
  const value = new URL(href).searchParams.get(AUTH_PARAM);
  return value === "sign-in" || value === "sign-up" ? value : null;
};

/** The same URL without the auth query value, so a reload does not reopen it. Pure. */
export const withoutAuthParam = (href: string): string => {
  const url = new URL(href);
  url.searchParams.delete(AUTH_PARAM);
  return url.toString();
};

/**
 * Opens the auth dialog when the URL asks for it, just after mount, and removes the
 * query value from the address bar. Returns the cleanup for `useEffect`. Like the payment
 * notice, the value is removed only when the timer fires, so React's dev double effect
 * (and the chat frame remounting once its id is made) never loses it.
 */
export const openAuthFromUrl = (
  openAuth: (screen: AuthScreen) => void,
): (() => void) => {
  const screen = authScreenFromUrl(window.location.href);
  if (screen === null) return () => {};
  const timer = setTimeout(() => {
    window.history.replaceState(
      window.history.state,
      "",
      withoutAuthParam(window.location.href),
    );
    openAuth(screen);
  }, 0);
  return () => clearTimeout(timer);
};
