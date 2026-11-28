/**
 * `/` with a session: the empty workspace, the same page as `/new` (spec 0018, AC-1).
 * Without a session cookie `src/proxy.ts` rewrites `/` to the landing page instead.
 */
export { default } from "./new/page";
