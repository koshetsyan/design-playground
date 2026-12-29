import { readFile } from "node:fs/promises";
import path from "node:path";

import { makeFrameAddress, readEntries } from "../../kit/browser/entries.js";
import { EXAMPLE } from "../support/folder.mjs";
import { expect, pick, shownFrame, test } from "../support/playground.js";

const manifest = JSON.parse(await readFile(path.join(EXAMPLE, "manifest.json"), "utf8"));
const { entries, problems } = readEntries(manifest);

const markWindow = (frame) => frame.locator("html").evaluate(() => (window.isSameLoad = true));
const hasMark = (frame) => frame.locator("html").evaluate(() => window.isSameLoad === true);
const dark = (page) => page.getByRole("switch", { name: "Dark" });

test("the example keeps the contract", () => {
  expect(problems).toEqual([]);
  expect(entries.length).toBeGreaterThan(0);
});

for (const entry of entries) {
  test(`every state of ${entry.id} says it is ready and draws`, async ({ page }) => {
    const errors = [];

    page.on("pageerror", (error) => errors.push(error.message));

    for (const state of entry.states) {
      await page.goto(makeFrameAddress(entry, { state: state.id, theme: "light", values: {} }));

      await expect(page.locator("html")).toHaveAttribute("data-preview-ready", "");
      await expect(page.locator("html")).not.toHaveAttribute("data-preview-error");
      // The text on screen, which leaves out the source of the page's script.
      await expect(page.locator("body")).toHaveText(/\S/, { useInnerText: true });
    }

    expect(errors).toEqual([]);
  });
}

test("the workbench shows the overview and opens an entry", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("main .tile iframe:not(.pending)")).toHaveCount(1);

  await page
    .locator("main")
    .getByRole("link", { name: /Button/ })
    .click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Button");
  await expect(shownFrame(page).getByRole("button", { name: "Save changes" })).toBeVisible();
  await expect(page.locator("main .code code")).toHaveText(
    '<button class="button primary" data-color="blue">Save changes</button>',
  );
});

test("an option and the theme reach the live frame with no load", async ({ page }) => {
  await page.goto("./?entry=components/button&theme=light");

  const frame = shownFrame(page);

  await expect(frame.getByRole("button", { name: "Save changes" })).toBeVisible();
  await markWindow(frame);

  await page.getByRole("radio", { name: "danger" }).check();
  await pick(page, "icon", "plus-after");
  await page.getByLabel("label").fill("Delete");
  await page.getByRole("switch", { name: "disabled" }).check();

  const button = frame.getByRole("button", { name: "Delete" });

  await expect(button).toHaveClass("button danger");
  await expect(button).toBeDisabled();
  await expect(button.locator("img:last-child")).toHaveAttribute("src", "plus.svg");

  await dark(page).check();

  await expect(frame.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(button).toHaveClass("button danger");
  expect(await hasMark(frame)).toBe(true);
});

test("a state loads anew, and what it sets wins over what was chosen", async ({ page }) => {
  await page.goto("./?entry=components/button&c.disabled=false&c.variant=secondary");
  await expect(shownFrame(page).getByRole("button")).toHaveClass("button secondary");

  await page.getByRole("button", { name: "Disabled" }).click();

  await expect(shownFrame(page).getByRole("button")).toBeDisabled();
  await expect(page.getByRole("switch", { name: "disabled" })).toBeChecked();
  await expect(page.getByRole("switch", { name: "disabled" })).toBeDisabled();
});

test("a change of theme keeps what a person typed in a page", async ({ page }) => {
  await page.goto("./?entry=pages/sign-in&theme=light");

  const frame = shownFrame(page);

  await frame.getByLabel("Email").fill("kim@example.com");
  await markWindow(frame);
  await dark(page).check();

  await expect(frame.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(frame.getByLabel("Email")).toHaveValue("kim@example.com");
  expect(await hasMark(frame)).toBe(true);
});

const makePage = (script) => `<!doctype html>
<html lang="en">
  <body>
    <script type="module">
      import { preview } from "./kit/frame.js";
      ${script}
    </script>
  </body>
</html>`;

// Each row: an entry, the script of its page, and the reason that the page's error mark carries.
const FAILING = [
  ["draw-throws", `preview(() => { throw new Error("<b>broken</b>"); });`, "<b>broken</b>"],
  ["draw-rejects", `preview(async () => Promise.reject("no <data>"));`, "no <data>"],
  ["script-throws", `preview(); throw new Error("after the start");`, "after the start"],
  ["promise-is-lost", `preview(); void Promise.reject(new Error("lost"));`, "lost"],
  ["no-message", `preview(() => { throw new Error(); });`, "The page failed with no message."],
  ["opens-nothing", `preview(({ open }) => open("gone"));`, "“gone” is not a screen of this prototype."],
];

const makeEntry = (id, change) => ({
  id,
  kind: "page",
  title: id,
  about: "A page.",
  frame: `${id}.html`,
  states: [{ id: "default", title: "Default" }],
  ...change,
});

test("a page that fails carries the error mark with its reason, as text", async ({ page, serveFiles }) => {
  const address = await serveFiles({
    "manifest.json": { entries: [...FAILING.map(([id]) => makeEntry(id)), makeEntry("wrong", { about: "" })] },
    ...Object.fromEntries(FAILING.map(([id, script]) => [`${id}.html`, makePage(script)])),
    "other.html": makePage("preview();"),
  });
  const reasons = [
    ...FAILING.map(([id, , reason]) => [`${id}.html?entry=${id}`, reason]),
    ["other.html?entry=wrong", "wrong: about: must be a non-empty string"],
    ["other.html?entry=gone", "The list has no entry “gone”."],
    ["gone.html?entry=gone", "No such file: /gone.html."],
  ];

  for (const [target, reason] of reasons) {
    await page.goto(new URL(target, address).href);

    await expect(page.locator("html")).toHaveAttribute("data-preview-error", reason);
    await expect(page.locator("b, data")).toHaveCount(0);
  }
});

test("a plain page is ready, and a later draw that fails sets the error mark", async ({ page, serveFiles }) => {
  const address = await serveFiles({
    "manifest.json": { entries: [makeEntry("plain"), makeEntry("late")] },
    "plain.html": makePage("preview();"),
    "late.html": makePage(`let draws = 0; preview(() => { if (++draws > 1) throw new Error("late"); });`),
  });
  const html = page.locator("html");

  await page.goto(new URL("plain.html?entry=plain&theme=dark", address).href);
  await expect(html).toHaveAttribute("data-preview-ready", "");
  await expect(html).toHaveAttribute("data-theme", "dark");

  await page.goto(new URL("late.html?entry=late", address).href);
  await expect(html).toHaveAttribute("data-preview-ready", "");
  await page.evaluate(() => postMessage({ type: "preview:update", theme: "dark", values: {} }, location.origin));
  await expect(html).toHaveAttribute("data-preview-error", "late");
});
