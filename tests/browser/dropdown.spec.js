import { dropdown, expect, pick, test } from "../support/playground.js";

const list = (page, name) => page.getByRole("listbox", { name });
const row = (page, name) => page.getByRole("option", { name, exact: true });
const tick = (locator) => locator.evaluate((element) => getComputedStyle(element, "::before").visibility);

async function openButton(page, more = "") {
  await page.goto(`./?entry=components/button${more}`);
  await expect(page.locator("#boot")).toHaveCount(0);
  await expect(page.locator("main iframe:not(.pending)")).toHaveCount(1);
}

test("the mouse opens the list, which shows the tick, the colors and the icons, and picks", async ({ page }) => {
  await openButton(page);
  await dropdown(page, "color").click();

  await expect(row(page, "blue")).toHaveAttribute("aria-selected", "true");
  expect(await tick(row(page, "blue"))).toBe("visible");
  expect(await tick(row(page, "violet"))).toBe("hidden");
  await expect(row(page, "violet").locator(".dot")).toHaveCSS("background-color", "rgb(114, 64, 184)");

  await row(page, "violet").click();

  await expect(list(page, "color")).toBeHidden();
  await expect(dropdown(page, "color")).toHaveText("violet");
  await expect(dropdown(page, "color")).toBeFocused();

  await dropdown(page, "icon").click();
  await expect(row(page, "check").locator("img")).toHaveAttribute("src", "check.svg");
  await expect(row(page, "none").locator("img")).toHaveCount(0);

  // A second press on the button closes its list.
  await dropdown(page, "icon").click();
  await expect(list(page, "icon")).toBeHidden();
});

test("the arrows, Home, End, typing, Enter, Space, Escape and Tab work", async ({ page, browserName }) => {
  await openButton(page);

  const button = dropdown(page, "color");
  const press = async (key, focused) => {
    await page.keyboard.press(key);
    await expect(row(page, focused)).toBeFocused();
  };

  await button.focus();
  await press("ArrowDown", "blue");
  await press("End", "gray");
  await press("ArrowUp", "amber");
  await press("Home", "blue");
  await press("ArrowDown", "violet");
  // Typing takes no notice of capitals.
  await press("G", "green");
  await page.keyboard.press("Enter");
  await expect(button).toHaveText("green");
  await expect(button).toBeFocused();

  await press("ArrowUp", "green");
  await press("ArrowDown", "amber");
  await page.keyboard.press("Space");
  await expect(list(page, "color")).toBeHidden();
  await expect(button).toHaveText("amber");

  await page.keyboard.press("Enter");
  await press("ArrowDown", "gray");
  await page.keyboard.press("Escape");
  await expect(list(page, "color")).toBeHidden();
  await expect(button).toHaveText("amber");
  await expect(button).toBeFocused();

  await page.keyboard.press("Enter");
  // WebKit, as Safari does, leaves buttons out of the plain Tab order.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(list(page, "color")).toBeHidden();
  await expect(dropdown(page, "icon")).toBeFocused();
});

test("a press outside closes the list and returns the focus, unless it takes the focus itself", async ({ page }) => {
  await openButton(page);
  await dropdown(page, "color").click();
  await page.locator("main h1").click();

  await expect(list(page, "color")).toBeHidden();
  await expect(dropdown(page, "color")).toBeFocused();

  // The prototype is a document of its own, away from the list.
  await dropdown(page, "color").click();
  const frame = await page.locator("main iframe").boundingBox();

  await page.mouse.click(frame.x + 40, frame.y + 20);
  await expect(list(page, "color")).toBeHidden();
  await expect(dropdown(page, "color")).toBeFocused();

  await dropdown(page, "color").click();
  await page.getByRole("searchbox").click();

  await expect(list(page, "color")).toBeHidden();
  await expect(page.getByRole("searchbox")).toBeFocused();
});

test("the list closes when the page scrolls or the window is resized", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 500 });
  await openButton(page);
  await dropdown(page, "color").click();
  await page.locator("#page").evaluate((element) => element.scrollBy(0, 60));
  await expect(list(page, "color")).toBeHidden();

  await dropdown(page, "color").click();
  await page.setViewportSize({ width: 1000, height: 500 });
  await expect(list(page, "color")).toBeHidden();
});

test("Size is a dropdown, and Custom takes a width", async ({ page }) => {
  await openButton(page);
  await pick(page, "Size", "Custom…");

  const field = page.getByRole("spinbutton", { name: "Width in pixels" });

  await expect(field).toBeFocused();
  await expect(field).toHaveValue("390");
  await field.fill("500");

  await expect(page).toHaveURL(/width=500/);
  await expect(dropdown(page, "Size")).toHaveText("Custom…");
});

test.describe("on a narrow touch screen", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true });

  test("a tap opens and picks, the list is not cut off, and the size fits its field", async ({ page }) => {
    await openButton(page);

    const face = dropdown(page, "Size").locator("span");

    expect(await face.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);

    // With its button at the foot of the window, the list has to open above it.
    const button = dropdown(page, "color");

    await button.evaluate((element) => element.scrollIntoView({ block: "end" }));
    await button.tap();

    const box = await list(page, "color").boundingBox();

    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual((await button.boundingBox()).y);

    await row(page, "gray").tap();
    await expect(button).toHaveText("gray");

    // A tap on the prototype, which is a document of its own, is a press outside too.
    await page.locator("main iframe").evaluate((element) => element.scrollIntoView({ block: "end" }));
    await dropdown(page, "Size").tap();
    const frame = await page.locator("main iframe").boundingBox();

    await page.touchscreen.tap(frame.x + frame.width - 10, frame.y + frame.height - 10);
    await expect(list(page, "Size")).toBeHidden();

    // Beside the field for a width there is no room for a word, so the button keeps its arrow.
    await pick(page, "Size", "Custom…");
    await expect(face).toBeHidden();
    expect((await dropdown(page, "Size").boundingBox()).width).toBeGreaterThanOrEqual(44);
    expect(await page.locator("header").evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  });
});
