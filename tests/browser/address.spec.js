import { dropdown, expect, pick, shownFrame, test } from "../support/playground.js";

const dark = (page) => page.getByRole("switch", { name: "Dark" });

test("an address reopens what it shows, over what was kept where it is opened", async ({ page, browser, baseURL }) => {
  await page.goto("./?entry=components/button");
  await page.getByRole("button", { name: "Every variant" }).click();
  await page.getByLabel("label").fill("Send");
  await pick(page, "Size", "Tablet · 768");
  await dark(page).check();

  const other = await browser.newContext({ baseURL });
  const second = await other.newPage();

  await second.addInitScript(() => {
    localStorage.setItem("preview-width", "320");
    localStorage.setItem("preview-theme", "light");
  });
  await second.goto(page.url());

  await expect(second.getByRole("button", { name: "Every variant" })).toHaveAttribute("aria-pressed", "true");
  await expect(second.getByLabel("label")).toHaveValue("Send");
  await expect(dropdown(second, "Size")).toHaveText("Tablet · 768");
  await expect(dark(second)).toBeChecked();
  await expect(shownFrame(second).getByRole("button", { name: "Send" })).toHaveCount(3);
  await other.close();
});

// Each row: an address that names what is not there, what is said, and the address it becomes.
const BUTTON = "entry=components%2Fbutton";
const REST = "width=fill&theme=light";
const UNKNOWN = [
  ["entry=gone", ["No entry has the id “gone”. This is the overview."], REST],
  [`${BUTTON}&state=gone`, ["Button has no state “gone”. This is “One button”."], `${BUTTON}&${REST}`],
  [
    "entry=pages%2Forders&state=gone",
    ["Orders has no scenario “gone”. This is “Filled”."],
    `entry=pages%2Forders&${REST}`,
  ],
  [`${BUTTON}&c.tone=x`, ["Button has no option “tone”."], `${BUTTON}&${REST}`],
  [`${BUTTON}&c.variant=loud`, ["variant has no value “loud”. It is “primary”."], `${BUTTON}&${REST}`],
  [`${BUTTON}&width=9000&theme=sepia`, [], `${BUTTON}&${REST}`],
];

test("an address that names what is not there says so, and is corrected", async ({ page }) => {
  const notice = page.locator("#notices p");

  for (const [query, lines, corrected] of UNKNOWN) {
    await page.goto(`./?${query}`);

    await expect.poll(() => new URL(page.url()).search).toBe(`?${corrected}`);
    await expect(notice).toHaveText(lines);
  }

  await page.goto("./?entry=gone");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(notice).toHaveCount(0);
});

test("back and forward move from entry to entry, and keep the theme chosen last", async ({ page }) => {
  const heading = page.getByRole("heading", { level: 1 });

  await page.goto("./");
  await page
    .locator("main")
    .getByRole("link", { name: /Button/ })
    .click();
  await page.getByRole("button", { name: "Disabled" }).click();
  await dark(page).check();

  await page.goBack();
  await expect(heading).toHaveText("All components");
  await expect(dark(page)).toBeChecked();
  await expect(page).toHaveURL(/theme=dark/);

  await page.goForward();
  await expect(heading).toHaveText("Button");
  await expect(page.getByRole("button", { name: "Disabled" })).toHaveAttribute("aria-pressed", "true");
});
