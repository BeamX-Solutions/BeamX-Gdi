import type { MetadataRoute } from "next";

/**
 * Search and sharing settings (spec 0018): the landing page's title and description,
 * the robots rules, the sitemap and the JSON-LD. Pure, so the routes pass in the app URL
 * and the tests check every value.
 */

/** The landing page's title (AC-5). */
export const SITE_TITLE = "BeamX: grow your business with an AI adviser";

/** Under 160 characters, so search results show it whole (AC-5). */
export const SITE_DESCRIPTION =
  "Check an idea, measure your business health or build a marketing plan. Chat with BeamX, free to start, with reports for Nigerian small businesses.";

/** The headline, shared by the hero and the social card (AC-3, AC-5). */
export const SITE_HEADLINE = "Know what to fix first in your business";

export const COMPANY_NAME = "BeamX Solutions";
export const COMPANY_SITE = "https://beamxsolutions.com";

/**
 * The brand colors for the generated social card, which is drawn outside the page and
 * cannot read the CSS tokens (DESIGN.md, sampled from the logo, like the emails).
 */
export const CARD_COLORS = {
  royalBlue: "#02428E",
  sky: "#008BD8",
  orange: "#F27900",
  ink: "#1D1D1B",
  white: "#FFFFFF",
} as const;

/** The app's public address as a URL; localhost when the env value is empty or bad. */
export const siteUrlOf = (appUrl: string): URL => {
  try {
    return new URL(appUrl);
  } catch {
    return new URL("http://localhost:3000");
  }
};

/** Paths search engines may read (AC-6). */
export const INDEXED_PATHS = ["/", "/welcome", "/privacy", "/terms"] as const;

/** Private or app only paths kept out of search (AC-6). */
export const PRIVATE_PATHS = [
  "/c/",
  "/new",
  "/api/",
  "/credits",
  "/profile",
  "/design",
] as const;

/** `robots.txt` (AC-6). */
export const robotsFor = (site: URL): MetadataRoute.Robots => ({
  rules: {
    userAgent: "*",
    allow: [...INDEXED_PATHS],
    disallow: [...PRIVATE_PATHS],
  },
  sitemap: new URL("/sitemap.xml", site).toString(),
});

/** `sitemap.xml`: the landing page and the two policies (AC-6). */
export const sitemapFor = (
  site: URL,
  policiesUpdated: string,
): MetadataRoute.Sitemap => [
  {
    url: new URL("/", site).toString(),
    changeFrequency: "monthly",
    priority: 1,
  },
  ...["/privacy", "/terms"].map((path) => ({
    url: new URL(path, site).toString(),
    lastModified: policiesUpdated,
    changeFrequency: "yearly" as const,
    priority: 0.3,
  })),
];

/** The landing page's structured data: who BeamX is and what the app is (AC-7). */
export const landingJsonLd = (site: URL) => {
  const url = new URL("/", site).toString();
  const organization = {
    "@type": "Organization",
    "@id": `${COMPANY_SITE}/#organization`,
    name: COMPANY_NAME,
    url: COMPANY_SITE,
    logo: new URL("/brand/logo.png", site).toString(),
    sameAs: [COMPANY_SITE],
  };
  return {
    "@context": "https://schema.org",
    "@graph": [
      organization,
      {
        "@type": "SoftwareApplication",
        name: "BeamX Workspace",
        url,
        description: SITE_DESCRIPTION,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        inLanguage: "en",
        publisher: { "@id": organization["@id"] },
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "NGN",
          description: "Free to start, no sign up needed",
        },
      },
    ],
  };
};

/**
 * JSON-LD as safe inline script text: `<` is escaped so no value can close the tag
 * (the Next JSON-LD guide's advice).
 */
export const jsonLdScript = (data: unknown): string =>
  JSON.stringify(data).replace(/</g, "\\u003c");

/** For chats, credits and the profile: never in search results (AC-6). */
export const PRIVATE_PAGE_ROBOTS = { index: false, follow: false } as const;
