import { describe, expect, it } from "vitest";
import {
  SITE_DESCRIPTION,
  jsonLdScript,
  landingJsonLd,
  robotsFor,
  siteUrlOf,
  sitemapFor,
} from "./seo";

const site = new URL("https://app.beamxsolutions.com");

describe("seo (spec 0018)", () => {
  it("keeps the description under 160 characters (AC-5)", () => {
    expect(SITE_DESCRIPTION.length).toBeLessThan(160);
  });

  it("falls back to localhost for an empty or bad app URL", () => {
    expect(siteUrlOf("https://app.beamxsolutions.com").host).toBe(
      "app.beamxsolutions.com",
    );
    expect(siteUrlOf("").toString()).toBe("http://localhost:3000/");
    expect(siteUrlOf("not a url").toString()).toBe("http://localhost:3000/");
  });

  it("allows the public pages and blocks the private ones (AC-6)", () => {
    const robots = robotsFor(site);
    const rules = Array.isArray(robots.rules) ? robots.rules[0] : robots.rules;
    expect(rules?.userAgent).toBe("*");
    expect(rules?.allow).toEqual(["/", "/welcome", "/privacy", "/terms"]);
    expect(rules?.disallow).toEqual([
      "/c/",
      "/new",
      "/api/",
      "/credits",
      "/profile",
      "/design",
    ]);
    expect(robots.sitemap).toBe("https://app.beamxsolutions.com/sitemap.xml");
  });

  it("lists the landing page and the two policies in the sitemap (AC-6)", () => {
    const entries = sitemapFor(site, "2026-11-28");
    expect(entries.map((e) => e.url)).toEqual([
      "https://app.beamxsolutions.com/",
      "https://app.beamxsolutions.com/privacy",
      "https://app.beamxsolutions.com/terms",
    ]);
    expect(entries[1]?.lastModified).toBe("2026-11-28");
  });

  it("describes BeamX and the app as free to start (AC-7)", () => {
    const data = landingJsonLd(site);
    const [org, app] = data["@graph"];
    expect(org).toMatchObject({
      "@type": "Organization",
      name: "BeamX Solutions",
      logo: "https://app.beamxsolutions.com/brand/logo.png",
      sameAs: ["https://beamxsolutions.com"],
    });
    expect(app).toMatchObject({
      "@type": "SoftwareApplication",
      applicationCategory: "BusinessApplication",
      url: "https://app.beamxsolutions.com/",
      offers: { "@type": "Offer", price: "0", priceCurrency: "NGN" },
    });
  });

  it("escapes < so the script tag can't be closed early", () => {
    const text = jsonLdScript({ name: "</script><script>alert(1)" });
    expect(text).not.toContain("<");
    expect(JSON.parse(text)).toEqual({ name: "</script><script>alert(1)" });
  });
});
