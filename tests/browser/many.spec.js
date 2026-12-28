import { expect, test } from "../support/playground.js";

const LONG = [
  "Überschriftengrößeneinstellungsschaltfläche für Benachrichtigungen und Datenschutz",
  "非常に長いコンポーネントの名前でも画面の幅をはみ出さないことを確かめる項目",
  "Ο πολύ μακρύς τίτλος ενός στοιχείου που δεν πρέπει να ξεπερνά το πλάτος",
];
const entries = Array.from({ length: 300 }, (unused, index) => ({
  id: `components/part-${index}`,
  kind: "component",
  title: LONG[index] ?? `Part ${index}`,
  about: "One of many.",
  frame: "part.html",
  states: [{ id: "default", title: "Default" }],
}));
const PART = `<!doctype html>
<html lang="en">
  <body>
    <p data-preview-content>A part</p>
    <script type="module">
      import { preview } from "./kit/frame.js";
      preview();
    </script>
  </body>
</html>`;

const overflows = (locator) => locator.evaluate((element) => element.scrollWidth - element.clientWidth);

test("300 entries, some with long titles, work in a narrow window", async ({ page, serveFiles }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(await serveFiles({ "manifest.json": { entries }, "part.html": PART }));

  const frames = page.locator("main .tile iframe");

  await expect(frames.first()).toBeAttached();
  expect(await frames.count()).toBeLessThan(20);
  expect(await overflows(page.locator("#page"))).toBe(0);

  const last = page.locator("main .tile").last();

  await last.scrollIntoViewIfNeeded();
  await expect(last.locator("iframe:not(.pending)")).toHaveCount(1);

  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.locator("#menu a")).toHaveCount(301);
  expect(await overflows(page.getByRole("navigation"))).toBe(0);

  await page.getByRole("navigation").getByRole("link", { name: LONG[0] }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(LONG[0]);
  expect(await overflows(page.locator("#page"))).toBe(0);
});

test("a size wider than the window is drawn smaller, and says so", async ({ page }) => {
  await page.goto("./?entry=pages/sign-in&width=1440");

  const note = page.locator("main .width-note");

  await expect(note).toHaveText(/^1440 px wide, shown at \d+%$/);

  await page.getByLabel("Size").selectOption("fill");
  await expect(note).toBeHidden();
});
