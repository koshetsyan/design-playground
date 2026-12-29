import { expect, holdBack, shownFrame, test } from "../support/playground.js";

test("the loading surface shows until the first entry is drawn", async ({ page }) => {
  const release = await holdBack(page, "**/manifest.json");

  await page.goto("./?entry=pages/sign-in");
  await expect(page.locator("#boot")).toContainText("Loading the design system…");

  release();

  await expect(page.locator("#boot")).toHaveCount(0);
  await expect(shownFrame(page).getByLabel("Email")).toBeVisible();
});

test("the shown entry stays, under a bar, until the next one is drawn", async ({ page }) => {
  await page.goto("./?entry=pages/sign-in");
  await expect(shownFrame(page).getByLabel("Email")).toBeVisible();

  const release = await holdBack(page, /sign-in\.html\?.*state=wrong/);

  await page.getByRole("button", { name: "Wrong password" }).click();

  await expect(page.locator("main .preview")).toHaveClass(/busy/);
  await expect(shownFrame(page).getByLabel("Email")).toBeVisible();
  // The next one is on its way, unseen.
  await expect(page.locator("main iframe.pending")).toHaveCSS("opacity", "0");

  release();

  await expect(page.locator("main iframe")).toHaveCount(1);
  await expect(page.locator("main .preview")).not.toHaveClass(/busy/);
});
