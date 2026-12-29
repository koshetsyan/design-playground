import { expect, test } from "../support/playground.js";

const code = (page) => page.locator("main .code code");
const panel = (page, title) => page.locator("main details").filter({ has: page.locator(`summary:text("${title}")`) });
const copy = (page) => page.locator("main .code button");
const SNIPPET = '<button class="button primary" data-color="blue">Save changes</button>';

test("a value with markup is shown as text", async ({ page }) => {
  const value = '<img src=x onerror="window.isRun = true"> & </code>';

  await page.goto("./?entry=components/button");
  await page.getByRole("textbox", { name: "label" }).fill(value);

  await expect(code(page)).toHaveText(`<button class="button primary" data-color="blue">${value}</button>`);
  await expect(page.locator("main .code img")).toHaveCount(0);
  expect(await page.evaluate(() => window.isRun)).toBeUndefined();
});

test("Copy copies the code and says so", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => (window.copied = text) } }),
  );
  await page.goto("./?entry=components/button");
  await copy(page).click();

  await expect(copy(page)).toHaveText("Copied");
  await expect(page.locator("#announcements")).toHaveText("Code copied.");
  expect(await page.evaluate(() => window.copied)).toBe(SNIPPET);
  await expect(copy(page)).toHaveText("Copy");
});

test("where there is no clipboard, Copy selects the code and says so", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await page.goto("./?entry=components/button");
  await copy(page).click();

  await expect(copy(page)).toHaveText("Selected");
  expect(await page.evaluate(() => getSelection().toString())).toBe(SNIPPET);
});

test("options and code are open at first, and stay as they were folded", async ({ page }) => {
  await page.goto("./?entry=components/button");

  for (const title of ["Options", "Code"]) {
    await expect(panel(page, title)).toHaveAttribute("open");
    await panel(page, title).locator("summary").click();
  }

  await page.reload();

  for (const title of ["Options", "Code"]) {
    await expect(panel(page, title).locator("summary")).toBeVisible();
    await expect(panel(page, title)).not.toHaveAttribute("open");
  }
});

test.describe("in a narrow window", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("the code is colored, and a long line scrolls inside it by the keyboard", async ({ page }) => {
    await page.goto("./?entry=components/button");

    const countColors = () =>
      code(page)
        .locator("span span")
        .evaluateAll((spans) => new Set(spans.map((span) => getComputedStyle(span).color)).size);

    await expect.poll(countColors).toBeGreaterThan(1);

    const lines = page.getByRole("group", { name: "Code" });

    await panel(page, "Code").locator("summary").focus();
    await page.keyboard.press("Tab");
    await expect(lines).toBeFocused();
    await page.keyboard.press("ArrowRight");

    await expect.poll(() => lines.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  });
});
