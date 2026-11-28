import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { robotsFor, siteUrlOf } from "@/lib/seo";

/** `robots.txt` (spec 0018, AC-6): the public pages in, the app and the API out. */
export default function robots(): MetadataRoute.Robots {
  return robotsFor(siteUrlOf(env.NEXT_PUBLIC_APP_URL));
}
