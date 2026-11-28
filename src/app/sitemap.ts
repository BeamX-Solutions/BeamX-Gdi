import type { MetadataRoute } from "next";
import { LEGAL } from "@/legal/config";
import { env } from "@/lib/env";
import { siteUrlOf, sitemapFor } from "@/lib/seo";

/** `sitemap.xml` (spec 0018, AC-6): the landing page and the two policies. */
export default function sitemap(): MetadataRoute.Sitemap {
  const updated =
    LEGAL.privacyUpdated > LEGAL.termsUpdated
      ? LEGAL.privacyUpdated
      : LEGAL.termsUpdated;
  return sitemapFor(siteUrlOf(env.NEXT_PUBLIC_APP_URL), updated);
}
