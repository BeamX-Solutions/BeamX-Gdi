import { expect, test, type Page } from "@playwright/test";

// Spec 0019. The session lookup is stubbed, so this needs no database or Blob store.

const stubSession = (page: Page, session: unknown) =>
  page.route("**/api/auth/get-session**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(session),
    }),
  );

test("a guest's paperclip asks them to create an account and uploads nothing (AC-2)", async ({
  page,
}) => {
  await stubSession(page, null);
  const uploads: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/files/")) uploads.push(r.url());
  });
  await page.goto("/new");
  await page.getByRole("button", { name: "Attach a file" }).click();
  await expect(
    page.getByText("Create a free account to attach files"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign up" })).toBeVisible();
  expect(uploads).toEqual([]);
});

test("an account's file shows as a chip before sending, and a wrong type is refused (AC-1, AC-3)", async ({
  page,
}) => {
  const userId = "0190a000-0000-7000-8000-0000000000aa";
  await stubSession(page, {
    session: {
      id: "s1",
      userId,
      token: "t",
      expiresAt: "2099-01-01T00:00:00.000Z",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    },
    user: {
      id: userId,
      name: "Ada",
      email: "ada@example.com",
      emailVerified: true,
      isAnonymous: false,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    },
  });
  // The upload URL route answers slowly, so the chip stays in its uploading state.
  await page.route("**/api/files/upload", () => undefined);
  await page.goto("/new");

  const input = page.locator('input[type="file"]');
  await input.setInputFiles({
    name: "run.exe",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("MZ"),
  });
  await expect(page.getByText("You can attach a PDF")).toBeVisible();

  await input.setInputFiles({
    name: "sales.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("month,sales\nJan,100\n"),
  });
  const pending = page.getByRole("list", { name: "Files to send" });
  await expect(pending.getByText("sales.csv")).toBeVisible();
  // Send waits for the upload.
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  await pending.getByRole("button", { name: "Remove sales.csv" }).click();
  await expect(pending).toBeHidden();
});
