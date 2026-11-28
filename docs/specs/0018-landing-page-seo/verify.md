# Verify: Public landing page and SEO · spec 0018 · updated 2026-11-28

_Steps derived from spec 0018 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

- [ ] In a private window (no cookies), open `/` → the landing page shows, the address stays `/` → AC-1
- [ ] With a guest or account session, open `/` → the workspace (starter prompts) shows, not the landing page → AC-1
- [ ] Clear only the `better-auth.session_token` cookie (or `__Secure-better-auth.session_token` on HTTPS), reload `/` → the landing page → AC-1
- [ ] Open `/welcome` directly → the same page; its `link rel="canonical"` points at `/` → AC-2
- [ ] Top to bottom: header (logo, Sign in, theme menu), the hero with "Understand and grow your business", the supporting line, Start free and "No sign up needed to start", the preview (two bubbles and a 62/100 score card), the three tools with "30 credits (₦3,000)", "150 credits (₦15,000)", "500 credits (₦50,000)", How it works in three steps, the strategy call band, the privacy line linking `/privacy`, and the footer (Terms, Privacy, beamxsolutions.com, this year) → AC-3
- [ ] Change a tool's `creditPrice` or `billingConfig.ngnPerCredit` locally, rebuild → the price line follows (the price comes from the tool module, the naira from the billing config) → AC-3
- [ ] Tap Start free → `/new` with the starter prompts; send a message → the URL becomes `/c/<id>` and a guest session exists → AC-4
- [ ] Tap Sign in → `/new` opens with the Sign in dialog; the `?auth=sign-in` value is gone from the address bar; closing the dialog leaves the chat usable → AC-4
- [ ] Both themes at 360 and 1280 wide: no sideways scroll, tokens only, Montserrat everywhere → AC-8
- [ ] DevTools Network on `/`: the only images are the logo (and its mark on phones); no chat or markdown bundle loads → AC-8
- [ ] Lighthouse on the preview deploy, mobile and desktop: performance, accessibility, best practices and SEO each at least 90 → AC-8

## Commands

- [ ] `curl -s <preview>/ | grep -E 'og:image|twitter:card|theme-color|application/ld\+json'` → og:image (1200 by 630), `summary_large_image`, the theme color, one JSON-LD script with `Organization` and `SoftwareApplication` → AC-5, AC-7
- [ ] `curl -sI <preview>/opengraph-image` → `200`, `image/png` → AC-5
- [ ] Paste the preview URL into the LinkedIn Post Inspector or a WhatsApp chat → the card shows the logo and headline → AC-5
- [ ] `curl -s <preview>/robots.txt` → Allow `/`, `/welcome`, `/privacy`, `/terms`; Disallow `/c/`, `/new`, `/api/`, `/credits`, `/profile`, `/design`; a Sitemap line → AC-6
- [ ] `curl -s <preview>/sitemap.xml` → exactly `/`, `/privacy`, `/terms`, all on `NEXT_PUBLIC_APP_URL` → AC-6
- [ ] `curl -s <preview>/new | grep 'name="robots"'` (and `/credits`, `/profile`, a `/c/<id>`) → `noindex, nofollow` → AC-6
- [ ] `pnpm exec playwright test e2e/landing.spec.ts` → all pass in the four projects → AC-9

## Value sourcing

- [ ] `metadataBase`, canonical, og:url, sitemap and JSON-LD URLs all use `NEXT_PUBLIC_APP_URL`: on a preview with it unset they use the per deploy URL; on Production they use `https://app.beamxsolutions.com` once set → AC-5, AC-6
- [ ] Footer year comes from a `"use cache"` value refreshed daily: it reads the current year → AC-3

## Acceptance-criteria coverage

- AC-1: steps 1 to 3 · AC-2: step 4 · AC-3: steps 5, 6, footer year · AC-4: steps 7, 8 · AC-5: curl head, OG image, share preview, URL source · AC-6: robots, sitemap, noindex · AC-7: curl head · AC-8: widths and themes, network, Lighthouse · AC-9: Playwright command
