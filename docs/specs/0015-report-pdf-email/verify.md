# Verify: Report PDF and email · spec 0015 · updated 2026-12-17

_Steps derived from spec 0015 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Recorded by `/check verify` (2026-12-17) · met, except real email delivery

- Ran on `main` at d001e00 with `pnpm dev` against the dev branch. Pages were rendered to images with pdf.js in a headless browser and looked at one by one.
- AC-1, AC-3 met: the layout fixes hold. A real Stellar report (4 pages) and a two page Beacon fixture with a long business name: the name wraps clear of the logo, the date sits under it, the score sits above the verdict, the header repeats on every page, and "beamxsolutions.com" with "1 / 4" … "4 / 4" sits at the foot of every page. The route gives `200 application/pdf`, `BeamX-Stellar-2026-12-17.pdf`, `%PDF-`; another account and an unknown run get `404`; no session gets `401`.
- AC-2 met by eye: the Luna plan (14 pages) has the cover, the contents with page numbers, the eight sections and Next Steps ending "Book a free strategy call with BeamX to get started."; nothing overlaps.
- AC-4 met: Montserrat in every PDF, bold and regular weights render as expected, brand blues and orange show. The embedded subsets are all named `Montserrat-Thin` (naming only).
- AC-5 partly: the email route answers `200 {"sentTo":"f***@test.beamx"}` for an account. Real delivery through Resend is still unchecked (no Resend key locally): send one from the live app and check the inbox.
- AC-6: the `/design` "Keep this report" axe scans pass in CI (e2e on PR #65, both themes).
- AC-7 met: the only event is `report_emailed` with `runId`.

## Fixed by `/debug` (2026-12-02) · confirmed by the 2026-12-17 run

- Overlaps: the page's `lineHeight: 1.45` reaches every child as a fixed 14.5 points, not a ratio, so the 20 point title and the 28 point score got 14.5 point lines (measured: wrapped title lines 14.5 apart). The title, headings and score now set their own `lineHeight` (title lines 24 apart). The header's text column now has `flex: 1` and a gap, so a long business name wraps before the logo.
- Footer: react-pdf 4.9 misplaces a `fixed` absolute element anchored with `bottom` (y 6598 on page 1, 474310 on page 2), and an explicit height drops the page number. Anchored from the top instead (`A4_HEIGHT - 36`): "beamxsolutions.com" and "1 / 2", "2 / 2" now sit 28 points above the bottom edge of every page. Checked by eye on a two page Beacon PDF with a long business name.
- Luna's layout inherits the same way, but its cover sets its own line height (the 22 point business name wraps 26.8 apart) and its section titles fit on one line, so nothing overlaps there.
- Regression tests in `src/pdf/pdf.test.ts` ("block report PDF layout"): they read each text run's real position from the page streams and check that all text is inside the page, the footer and page number sit at the foot of every page, wrapped title lines are at least 20 points apart with the date below them, and the verdict sits at least 12 points under the score. All four fail on the old layout and pass now. Not pinned: the title clearing the logo (needs glyph widths); checked by eye.

## Recorded by `/check verify` (2026-12-02) · FAIL on AC-1, AC-3

- Ran on `main` at 59c037e, production build with the scripted model (`E2E_FAKE_AI=true`, limits lifted as in the e2e config), one guest who signed up, then Stellar, Beacon and Luna in three chats. PDFs were saved and read page by page.
- AC-1, AC-3 fail in the shared block layout (Stellar and Beacon): the date is drawn over the title's last line; a long title (Beacon's business name) wraps into the logo and the date; the big score ("100 / 100") is drawn over the verdict sentence; the footer ("beamxsolutions.com" and "1 / 2") is in the file but placed at y ≈ 6598 on an 842 point page, so no page shows it. → `/debug report pdf & email`, in `src/pdf/` (the block layout header, score block and footer).
- AC-2 met as text: the Luna plan is 14 pages with the cover, the contents with page numbers (01 Executive Summary 3 … 08 Investment & ROI 13), the eight sections, and Next Steps ending "Book a free strategy call with BeamX to get started." Its pages were not looked at by eye (no renderer for a 14 page file here), so its layout is unchecked.
- AC-4: every PDF embeds Montserrat and the brand blues show in Stellar and Beacon. Every Luna font subset is named `Montserrat-Thin` (a variable font's default name, probably); the Stellar pages render bold where expected, so this looks like naming only. Worth a look while fixing the layout.
- AC-1 met for the route: `200 application/pdf`, `BeamX-<Tool>-2026-12-02.pdf`, `%PDF-`, for all three tools; another visitor gets `404 not_found` for the Beacon run; the Luna run right after its last card (report `pending`) gets `409 not_ready`.
- AC-5, AC-6 met in the app: a guest sees "Want it by email? Create a free account" (opens sign up), has no Email button, and `POST /email` gives `401 sign_in_required`; an account gets "Sent to e***@signup.test"; emails 2 to 5 give `200`, the 6th `429`, and the button then says "You've emailed a lot of reports this hour. Try again later, or download the PDF." The email's body (headline, Open the chat, strategy call line) and real delivery through Resend were not checked: locally it is printed to the terminal with only the file name and size. Needs a preview with the Resend key.
- AC-7 met: the structured events are `report_emailed` with `runId` only. The address shows only in the local `[dev]` printer, which runs without a Resend key off Vercel.

## Recorded during the build (2026-11-27)

- `e2e/beacon-flow.spec.ts` (scripted fake model) passed on desktop light and phone dark: after the ready Beacon report, Download PDF returns `200 application/pdf` named `BeamX-Beacon-<day>.pdf` starting with `%PDF-`, and Email me this report shows "Sent to a***@…" (off Vercel with no Resend key, the email is printed to the server terminal).
- `e2e/flow.spec.ts` gained the guest check (Download PDF works, no email button, "Create a free account" shown), but did not run to that point locally: the guest starter grant per IP cap on this machine leaves the guest short of credits. CI runs it.
- `e2e/design.spec.ts` passes with the new "Keep this report" showcase; its axe scan now has a 90 second budget, since the page took close to 30 seconds on a phone under load.
- Unit tests: `src/pdf/pdf.test.ts` renders a real Beacon PDF and a real Luna plan (more than 5 pages); `src/assistant/report-share.test.ts` covers the file name, the Lagos date, owner only, not ready, the guest refusal, 5 an hour, and the count given back on a failed send; `src/email/report-email.test.ts` covers the attachment and the template.
- The build traces `src/pdf/fonts/*.ttf` and `public/brand/logo.png` into both routes (checked in `.next/server/app/api/runs/[runId]/pdf/route.js.nft.json`).
- Not yet done: looking at the PDFs by eye (no PDF viewer on this machine), and a real email through Resend on a preview.

## UI / manual

- [x] A ready Stellar report shows Download PDF and Email me this report under it → AC-6
- [x] Download PDF saves `BeamX-Stellar-<day>.pdf`; it opens with the BeamX header, "Your Stellar report", the date, every panel section in order, and "beamxsolutions.com" with page numbers in the footer → AC-1, AC-3
- [x] A Beacon PDF shows the business name in its header, the score, the five area bars and the advisory sections → AC-3
- [x] A Luna PDF has the cover, the contents with page numbers, the eight sections, and Next Steps ending "Book a free strategy call with BeamX to get started." → AC-2
- [x] The PDFs use Montserrat and the brand blues → AC-4
- [ ] Email me this report (signed in) → "Sent to a***@gmail.com"; the email arrives with the PDF attached, the headline, an Open the chat button that opens this chat, and the strategy call line → AC-5, AC-6
- [x] A guest sees "Want it by email? Create a free account", which opens sign up → AC-5, AC-6
- [x] Send six emails within an hour → the sixth shows the hourly limit message → AC-5
- [x] `/design`: the four "Keep this report" states pass axe in both themes → AC-6

## Value sourcing

- [x] Another user's run id at `/api/runs/<id>/pdf` → `404`; a run still generating → `409 not_ready` → AC-1
- [x] Deploy logs for a download and an email show only `runId` and the outcome, never the address → AC-7
