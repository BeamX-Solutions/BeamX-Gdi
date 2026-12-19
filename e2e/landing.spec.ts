import { expect, test, type Page } from "@playwright/test";
import { scan, TURN_MS } from "./flow-helpers";

// Spec 0018: the public landing page at "/" for a visitor with no session, its Start
// free and Sign in, and what search engines and link previews read. The chat steps use
// the scripted fake model and need the database, like the other flow tests.

const HEADLINE = "Know what to fix first in your business";

const headline = (page: Page) =>
  page.getByRole("heading", { level: 1, name: HEADLINE });

const noHorizontalScroll = async (page: Page) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
};

test.describe("landing page (AC-1 to AC-4, AC-8)", () => {
  test("a fresh visitor at / sees the landing page, with no axe violations", async ({
    page,
  }) => {
    await page.goto("/");
    // The rewrite keeps the address on "/".
    await expect(page).toHaveURL(/\/$/);
    await expect(headline(page)).toBeVisible();
    await expect(page.getByText("No sign up needed to start")).toBeVisible();
    await expect(
      page.getByRole("figure", { name: "A short example chat with BeamX" }),
    ).toBeVisible();
    for (const tool of ["Stellar", "Beacon", "Luna"])
      await expect(
        page.getByRole("heading", { level: 3, name: tool }),
      ).toBeVisible();
    await expect(page.getByText("30 credits (₦3,000)")).toBeVisible();
    await expect(page.getByText("150 credits (₦15,000)")).toBeVisible();
    await expect(page.getByText("500 credits (₦50,000)")).toBeVisible();
    const footer = page.getByRole("contentinfo");
    await expect(
      footer.getByRole("link", { name: "Terms of use" }),
    ).toHaveAttribute("href", "/terms");
    await expect(
      footer.getByRole("link", { name: "Privacy notice" }),
    ).toHaveAttribute("href", "/privacy");
    await expect(
      footer.getByRole("link", { name: "beamxsolutions.com" }),
    ).toHaveAttribute("href", "https://beamxsolutions.com");
    await expect(footer).toContainText(`© ${new Date().getFullYear()}`);
    await noHorizontalScroll(page);
    await scan(page);
  });

  test("/welcome is reachable directly and points its canonical at /", async ({
    page,
  }) => {
    await page.goto("/welcome");
    await expect(headline(page)).toBeVisible();
    const canonical = await page
      .locator('link[rel="canonical"]')
      .getAttribute("href");
    expect(new URL(canonical ?? "").pathname).toBe("/");
  });

  test("Sign in opens the sign in dialog on the empty chat", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/new$/);
    await expect(page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
  });

  test("Start free opens the chat, a message makes a chat, and / then opens the workspace", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto("/");
    await page.getByRole("link", { name: "Start free" }).first().click();
    await expect(page).toHaveURL(/\/new$/);
    await expect(
      page.getByRole("button", { name: "I have a business idea" }),
    ).toBeEnabled();

    const box = page.getByRole("textbox", { name: "Message", disabled: false });
    await box.fill("Hello from the landing page");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/, { timeout: TURN_MS });

    // The guest now has a session cookie, so "/" serves the workspace, not the landing page.
    await page.goto("/");
    await expect(
      page.getByRole("textbox", { name: "Message", disabled: false }),
    ).toBeVisible({ timeout: TURN_MS });
    await expect(headline(page)).toHaveCount(0);
  });
});

test.describe("search and sharing (AC-5 to AC-7)", () => {
  test("the landing page carries its title, cards and structured data", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(
      "BeamX Lens: grow your business with an AI adviser",
    );
    const meta = (selector: string) =>
      page.locator(selector).first().getAttribute("content");
    const description = await meta('meta[name="description"]');
    expect(description?.length ?? 0).toBeGreaterThan(50);
    expect(description?.length ?? 999).toBeLessThan(160);
    expect(await meta('meta[name="twitter:card"]')).toBe("summary_large_image");
    expect(await meta('meta[name="theme-color"]')).toBeTruthy();
    expect(await meta('meta[property="og:image:width"]')).toBe("1200");
    expect(await meta('meta[property="og:image:height"]')).toBe("630");
    const image = await meta('meta[property="og:image"]');
    expect(image).toMatch(/^https?:\/\//);
    await expect(page.locator("html")).toHaveAttribute("lang", /^en\b/);

    const ld = JSON.parse(
      (await page
        .locator('script[type="application/ld+json"]')
        .textContent()) ?? "{}",
    ) as { "@graph": { "@type": string }[] };
    expect(ld["@graph"].map((n) => n["@type"])).toEqual([
      "Organization",
      "SoftwareApplication",
    ]);

    // The card image itself answers, as a PNG.
    const card = await page.request.get(new URL(image ?? "").pathname);
    expect(card.status()).toBe(200);
    expect(card.headers()["content-type"]).toBe("image/png");
  });

  test("robots.txt and sitemap.xml answer as specified", async ({
    request,
  }) => {
    const robots = await (await request.get("/robots.txt")).text();
    for (const path of ["/", "/welcome", "/privacy", "/terms"])
      expect(robots).toContain(`Allow: ${path}\n`);
    for (const path of [
      "/c/",
      "/new",
      "/api/",
      "/credits",
      "/profile",
      "/design",
    ])
      expect(robots).toContain(`Disallow: ${path}\n`);
    expect(robots).toMatch(/Sitemap: https?:\/\/.+\/sitemap\.xml/);

    const sitemap = await (await request.get("/sitemap.xml")).text();
    const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
      (m) => new URL(m[1] ?? "").pathname,
    );
    expect(urls).toEqual(["/", "/privacy", "/terms"]);
  });

  test("app pages send noindex", async ({ page }) => {
    for (const path of ["/new", "/credits", "/profile"]) {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        "content",
        /noindex/,
      );
    }
  });
});
