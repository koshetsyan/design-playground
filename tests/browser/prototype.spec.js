// Pages and prototypes: their bar, the way through a prototype and out of it, and their scenarios.
import { expect, shownFrame, test } from "../support/playground.js";

const back = (page) => page.getByRole("button", { name: "Back" });
const restart = (page) => page.getByRole("button", { name: "Restart" });
const scenario = (page, name) => page.getByRole("group", { name: "Scenario" }).getByRole("button", { name });
const heading = (frame) => frame.getByRole("heading", { level: 1 });
const unavailable = (page) => expect(back(page)).toHaveAttribute("aria-disabled", "true");
const available = (page) => expect(back(page)).toHaveAttribute("aria-disabled", "false");

test("a prototype is clicked through, and Back and Restart lead out again", async ({ page }) => {
  await page.goto("./?entry=prototypes/sign-up");

  const frame = shownFrame(page);

  await expect(heading(frame)).toHaveText("Your details");
  await unavailable(page);

  await frame.getByLabel("Name").fill("Kim");
  await frame.getByRole("button", { name: "Continue" }).click();
  await expect(heading(frame)).toHaveText("Pick a plan");
  await available(page);

  await frame.getByRole("link", { name: "Finish" }).click();
  await expect(heading(frame)).toHaveText("You are in");
  await expect(frame.getByText("Welcome, Kim. Your plan is Free.")).toBeVisible();

  await back(page).click();
  await back(page).click();
  await expect(heading(frame)).toHaveText("Your details");
  await expect(frame.getByLabel("Name")).toHaveValue("Kim");
  await unavailable(page);

  await frame.getByRole("button", { name: "Continue" }).click();
  await restart(page).click();
  await expect(heading(frame)).toHaveText("Your details");
  await expect(frame.getByLabel("Name")).toHaveValue("");
  await unavailable(page);
});

test("a scenario starts again from the first screen with its data, and so does Restart", async ({ page }) => {
  await page.goto("./?entry=prototypes/sign-up");

  const frame = shownFrame(page);

  await frame.getByRole("button", { name: "Continue" }).click();
  await expect(heading(frame)).toHaveText("Pick a plan");

  await scenario(page, "Invited").click();
  await expect(frame.getByLabel("Name")).toHaveValue("Sam Reed");
  await unavailable(page);

  await frame.getByLabel("Name").fill("Kim");
  await frame.getByRole("button", { name: "Continue" }).click();
  await restart(page).click();
  await expect(frame.getByLabel("Name")).toHaveValue("Sam Reed");
  await expect(scenario(page, "Invited")).toHaveAttribute("aria-pressed", "true");
});

test("a change of theme keeps the screen and what was typed", async ({ page }) => {
  await page.goto("./?entry=prototypes/sign-up&theme=light");

  const frame = shownFrame(page);

  await frame.getByRole("button", { name: "Continue" }).click();
  await frame.getByRole("radio", { name: "Team" }).check();
  await page.getByRole("switch", { name: "Dark" }).check();

  await expect(frame.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(heading(frame)).toHaveText("Pick a plan");
  await expect(frame.getByRole("radio", { name: "Team" })).toBeChecked();
  await available(page);
});

test("the address of a frame may name a screen, and one that it lacks fails", async ({ page }) => {
  const html = page.locator("html");

  await page.goto("sign-up.html?entry=prototypes/sign-up&screen=plan");
  await expect(html).toHaveAttribute("data-preview-ready", "");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pick a plan");

  await page.goto("sign-up.html?entry=prototypes/sign-up&screen=gone");
  await expect(html).toHaveAttribute("data-preview-error", "“gone” is not a screen of this prototype.");
});

test("a plain HTML page is a prototype with the same bar", async ({ page, serveFiles }) => {
  const manifest = {
    entries: [
      {
        id: "prototypes/plain",
        kind: "prototype",
        title: "Plain",
        about: "A page.",
        frame: "plain.html",
        states: [{ id: "default", title: "Default" }],
      },
    ],
  };
  const address = await serveFiles({
    "manifest.json": manifest,
    "plain.html": `<!doctype html><h1>Plain</h1>
      <script type="module">import { preview } from "./kit/frame.js"; preview();</script>`,
  });

  await page.goto(`${address}?entry=prototypes/plain`);

  await expect(heading(shownFrame(page))).toHaveText("Plain");
  await unavailable(page);
  await expect(restart(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Open alone" })).toHaveAttribute("href", /^plain\.html\?/);
  // One scenario is no choice.
  await expect(page.getByRole("group", { name: "Scenario" })).toHaveCount(0);
});

test("a scenario of a page loads it again from that scenario's data", async ({ page }) => {
  await page.goto("./?entry=pages/orders");

  const frame = shownFrame(page);
  const first = frame.getByRole("row").nth(1);

  await expect(back(page)).toHaveCount(0);
  await expect(first).toContainText("1042");
  await frame.getByRole("button", { name: "Oldest first" }).click();
  await expect(first).toContainText("1040");

  await scenario(page, "Empty").click();
  await expect(frame.getByRole("status").filter({ hasText: "No orders yet." })).toBeVisible();

  await scenario(page, "Filled").click();
  await expect(first).toContainText("1042");
});

// A bar of twelve scenarios, under a notice and the panel of problems, leaves no room for itself.
const CROWDED = {
  id: "pages/crowded",
  kind: "page",
  title: "Crowded",
  about: "A page.",
  frame: "crowded.html",
  states: Array.from({ length: 12 }, (_, index) => ({ id: `s${index}`, title: `Scenario number ${index}` })),
};

test("in a small window the preview keeps a usable height, and the page scrolls to it", async ({
  page,
  baseURL,
  serveFiles,
}) => {
  const crowded = await serveFiles({
    "manifest.json": { entries: [CROWDED, { ...CROWDED, id: "pages/wrong", title: "" }] },
    "crowded.html": `<!doctype html><h1>Crowded</h1>
      <script type="module">import { preview } from "./kit/frame.js"; preview();</script>`,
  });
  const orders = `${baseURL}?entry=pages/orders`;
  // Each row: the window, the address, what holds the frame and its least height.
  const rows = [
    [320, 256, orders, ".view .preview", 190],
    [568, 320, orders, ".view .preview", 230],
    [320, 568, `${crowded}?entry=pages/crowded`, ".view .preview", 300],
    [320, 256, `${crowded}?entry=pages/crowded&state=gone`, ".view .preview", 190],
    [320, 568, `${baseURL}?entry=components/button&width=1440`, ".playground .stage", 80],
  ];

  for (const [width, height, address, holder, least] of rows) {
    await page.setViewportSize({ width, height });
    await page.goto(address);

    const preview = page.locator(`main ${holder}`);

    await expect(page.locator("#boot")).toHaveCount(0);
    await expect(preview.locator("iframe:not(.pending)")).toBeAttached();
    await preview.scrollIntoViewIfNeeded();
    await expect(preview).toBeInViewport({ ratio: 0.9 });
    expect((await preview.boundingBox()).height, address).toBeGreaterThanOrEqual(least);
  }

  // With room to spare, the preview fills it and the page does not scroll.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(orders);
  await expect(page.locator("main .view iframe:not(.pending)")).toBeAttached();
  expect(await page.locator("#page").evaluate((box) => box.scrollHeight - box.clientHeight)).toBe(0);
});

test("at 320 px the bar wraps, with Back and Restart in sight", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("./?entry=prototypes/sign-up");

  for (const control of [back(page), restart(page), page.getByRole("link", { name: "Open alone" })]) {
    await expect(control).toBeInViewport({ ratio: 1 });
  }

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
