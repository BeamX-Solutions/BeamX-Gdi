import { expect, test } from "@playwright/test";

// Spec 0021, AC-1 and AC-10: the staff console is invisible to everyone but staff. A
// signed out visitor gets a real 404 from the proxy; a guest gets the not found page.

const PATHS = [
  "/staff",
  "/staff/audit",
  "/staff/clients/0193b3a0-0000-7000-8000-000000000001",
] as const;

for (const path of PATHS)
  test(`signed out, ${path} is a 404`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(404);
    expect(await response.text()).not.toContain("Audit log");
  });

test("a guest sees the not found page, never the console", async ({ page }) => {
  const signIn = await page.request.post("/api/auth/sign-in/anonymous", {
    headers: { origin: "http://localhost:3000" },
  });
  test.skip(!signIn.ok(), "guest sign in is unavailable here");
  const response = await page.goto("/staff");
  expect(response?.headers()["x-robots-tag"]).toContain("noindex");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Staff" })).toHaveCount(0);
});
