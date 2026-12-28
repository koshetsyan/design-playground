// An entry that is an image.
import { expect, shownFrame, test } from "../support/playground.js";

const picture = (page) => shownFrame(page).getByRole("img", { name: "Dashboard sketch" });
const widthOf = (locator) => locator.evaluate((element) => element.offsetWidth);

test("an image is drawn at the chosen width, and smaller where it does not fit", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto("./?entry=prototypes/sketch&width=390");

  await expect(picture(page)).toBeVisible();
  expect(await widthOf(picture(page))).toBe(390);

  await page.goto("./?entry=prototypes/sketch&width=1440");

  await expect(picture(page)).toBeVisible();
  expect(await widthOf(picture(page))).toBe(1440);
  await expect(page.getByText(/1440 px wide, shown at \d+%/)).toBeVisible();
});

test("an image that is missing fails with its reason", async ({ page, serveFiles }) => {
  const entry = {
    id: "prototypes/lost",
    kind: "prototype",
    title: "Lost",
    about: "A picture.",
    image: "lost.png",
    states: [{ id: "default", title: "Default" }],
  };
  const address = await serveFiles({ "manifest.json": { entries: [entry] } });

  await page.goto(`${address}?entry=prototypes/lost`);

  await expect(page.locator("main .failure")).toContainText("The image did not load: lost.png.");
});
