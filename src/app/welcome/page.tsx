import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { billingConfig } from "@/billing/config";
import {
  landingTools,
  previewMessages,
  previewNextSteps,
  previewReport,
} from "@/components/fixtures/landing";
import { LandingPage } from "@/components/landing/landing-page";
import { LEGAL, PRIVACY_PATH, TERMS_PATH } from "@/legal/config";
import { env } from "@/lib/env";
import {
  COMPANY_SITE,
  SITE_DESCRIPTION,
  SITE_HEADLINE,
  SITE_TITLE,
  jsonLdScript,
  landingJsonLd,
  siteUrlOf,
} from "@/lib/seo";

/**
 * The social card made by `src/app/opengraph-image.tsx`. Named here because a page's own
 * `openGraph` replaces the one it would inherit, image included.
 */
const card = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: SITE_TITLE,
  type: "image/png",
};

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "BeamX",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    locale: "en_NG",
    images: [card],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [card],
  },
};

/** This year, for the footer. Cached for a day, so the page stays static. */
async function currentYear(): Promise<number> {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

/**
 * The public landing page (spec 0018, AC-2, AC-3, AC-7). `/` shows it to a visitor with
 * no session (`src/proxy.ts`); it is reachable here too, with `/` as its canonical URL.
 * Fully static: no session read, tools and prices from their modules and the billing
 * config.
 */
export default async function WelcomePage() {
  const year = await currentYear();
  const site = siteUrlOf(env.NEXT_PUBLIC_APP_URL);
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(landingJsonLd(site)) }}
      />
      <LandingPage
        headline={SITE_HEADLINE}
        tools={landingTools}
        ngnPerCredit={billingConfig.ngnPerCredit}
        preview={{
          messages: previewMessages,
          report: previewReport,
          nextSteps: previewNextSteps,
        }}
        year={year}
        company={LEGAL.company}
        companySite={COMPANY_SITE}
        termsHref={TERMS_PATH}
        privacyHref={PRIVACY_PATH}
      />
    </>
  );
}
