import { dropdown, expect, pick, test } from "../support/playground.js";

const sections = (page) => page.locator("#menu details.section > summary");
const openSections = (page) => page.locator("#menu details.section[open] > summary");
const dark = (page) => page.getByRole("switch", { name: "Dark" });

test("the menu has four sections, says which are empty, and finds an entry by its title", async ({ page }) => {
  await page.goto("./");

  await expect(sections(page)).toHaveText(["Foundations", "Components", "Pages", "Prototypes"]);
  await expect(page.locator("#menu .empty")).toHaveText(["No foundations yet.", "No prototypes yet."]);

  await page.getByRole("searchbox").fill("butt");
  await expect(sections(page)).toHaveText(["Components"]);
  await expect(page.locator("#menu a")).toHaveText(["Button"]);

  await page.getByRole("searchbox").fill("zzz");
  await expect(page.locator("#menu")).toHaveText("No entry matches.");
});

test("what was folded, in the menu and the menu itself, stays so after a reload", async ({ page }) => {
  await page.goto("./");
  await sections(page).filter({ hasText: "Pages" }).click();
  await page.reload();
  await expect(openSections(page)).toHaveText(["Foundations", "Components", "Prototypes"]);

  await page.getByRole("button", { name: "Menu" }).click();
  await page.reload();
  await expect(page.getByRole("navigation")).toBeHidden();
});

test("the size and the theme hold from entry to entry, and after a visit with a bare address", async ({ page }) => {
  await page.goto("./");
  await pick(page, "Size", "Tablet · 768");
  await dark(page).check();
  await page.getByRole("link", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/entry=pages%2Fsign-in&width=768&theme=dark/);

  await page.goto("./");
  await expect(dropdown(page, "Size")).toHaveText("Tablet · 768");
  await expect(dark(page)).toBeChecked();
});

test.describe("with nothing kept", () => {
  test.use({ colorScheme: "dark" });

  test("the theme follows the system", async ({ page }) => {
    await page.goto("./");

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(dark(page)).toBeChecked();
  });
});

test("the focus moves to a new page, and stays where it is at the first load", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("#boot")).toHaveCount(0);
  await expect(page.locator("body")).toBeFocused();

  await page.getByRole("link", { name: "Sign in" }).click();

  await expect(page.getByRole("main")).toBeFocused();
});

test("the keyboard goes through the shell in the order it is seen, with a visible ring", async ({
  page,
  browserName,
}) => {
  // WebKit, as Safari does, leaves links out of the plain Tab order.
  const key = browserName === "webkit" ? "Alt+Tab" : "Tab";

  await page.goto("./?entry=pages/sign-in");
  await expect(page.locator("#boot")).toHaveCount(0);

  const stops = [
    page.getByRole("button", { name: "Menu" }),
    page.getByRole("link", { name: "Example design system" }),
    dropdown(page, "Size"),
    dark(page),
    page.getByRole("searchbox"),
    sections(page).first(),
  ];

  for (const stop of stops) {
    await page.keyboard.press(key);
    await expect(stop).toBeFocused();

    // The switch is unseen, and draws its ring on the track beside it.
    const ringed = (await stop.getAttribute("role")) === "switch" ? page.locator("header .track") : stop;

    await expect(ringed).toHaveCSS("outline-style", "solid");
  }
});

test.describe("in a narrow window", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("the menu opens over the page, and closes on a choice and on Escape", async ({ page }) => {
    await page.goto("./");

    const menu = page.getByRole("navigation");
    const button = page.getByRole("button", { name: "Menu" });

    // Closed, it is not shown, and so takes no focus.
    await expect(menu).toBeHidden();
    await button.click();
    await page.getByRole("searchbox").press("Escape");
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();

    await button.click();
    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(menu).toBeHidden();
  });
});

test("the overview counts its components, and says where to read when it has none", async ({ page, serveFixture }) => {
  const intro = page.locator("main .doc > p");

  await page.goto("./");
  await expect(intro).toHaveText(/^1 component\. /);

  await page.goto(await serveFixture("empty"));
  await expect(intro).toHaveText("No components yet. docs/entries.md says how to add one.");
});
