import AxeBuilder from "@axe-core/playwright";

import { dropdown, expect, holdBack, shownFrame, test } from "../support/playground.js";

const openList = (page) => dropdown(page, "color").click();
const FRAME = "main iframe:not(.pending)";
const followLink = (frame) => frame.getByRole("link", { name: "Settings" }).click();

async function goToPlan(page) {
  await shownFrame(page).getByRole("button", { name: "Continue" }).click();
  await expect(shownFrame(page).getByRole("heading", { name: "Pick a plan" })).toBeVisible();
}

// Each row: a surface, its address under the folder that shows it, what says it is there, and what
// has to be done to bring it up.
const SURFACES = [
  ["the overview", "", null, "main .tile iframe:not(.pending)"],
  ["a component at rest", "?entry=components/button", null, "main iframe:not(.pending)"],
  ["a component with a held option", "?entry=components/button&state=disabled", null, ".option.held"],
  ["a component with a list open", "?entry=components/button", null, ".popup:popover-open", openList],
  ["a notice over an entry", "?entry=components/button&state=gone", null, "#notices p"],
  ["a failed entry", "?entry=components/throws", "failing", "main .failure"],
  ["the panel of problems", "", "broken", "#problems li >> nth=0"],
  ["a page with a link notice", "?entry=pages/orders", null, FRAME, (page) => followLink(shownFrame(page))],
  ["a page alone with a link notice", "orders.html?entry=pages/orders", null, "preview-notice button", followLink],
  ["a prototype on a later screen", "?entry=prototypes/sign-up", null, FRAME, goToPlan],
  ["an image", "?entry=prototypes/sketch", null, FRAME],
  ["an image alone", "kit/image.html?entry=prototypes/sketch", null, "img"],
];

for (const [name, address, fixture, sign, act] of SURFACES) {
  test(`${name} passes axe, wide and narrow, light and dark`, async ({ page, baseURL, serveFixture }) => {
    const folder = fixture ? await serveFixture(fixture) : `${baseURL}`;

    for (const width of [320, 1440]) {
      for (const theme of ["light", "dark"]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(new URL(`${address}${address.includes("?") ? "&" : "?"}theme=${theme}`, folder).href);
        await expect(page.locator("#boot")).toHaveCount(0);
        await act?.(page);
        await expect(page.locator(sign)).toBeVisible();

        const { violations } = await new AxeBuilder({ page })
          .options({ rules: { "target-size": { enabled: true } } })
          .analyze();

        expect(
          violations.map((violation) => `${width} ${theme}: ${violation.id} ${violation.nodes[0].target}`),
        ).toEqual([]);
      }
    }
  });
}

/** The contrast of two computed colors, as WCAG defines it. */
function contrast(one, other) {
  const luminance = (color) => {
    const [red, green, blue] = color
      .match(/\d+(\.\d+)?/g)
      .slice(0, 3)
      .map((part) => part / 255)
      .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));

    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);

  return (light + 0.05) / (dark + 0.05);
}

const colorOf = (locator, property) => locator.evaluate((element, name) => getComputedStyle(element)[name], property);

test("the border of a field and the ring of the focus stand out in both themes", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    await page.goto(`./?entry=components/button&theme=${theme}`);
    await expect(page.locator("#boot")).toHaveCount(0);

    const ground = await colorOf(page.locator("body"), "backgroundColor");

    for (const field of [dropdown(page, "Size"), page.getByLabel("label"), page.locator("header .track")]) {
      expect(contrast(await colorOf(field, "borderTopColor"), ground)).toBeGreaterThanOrEqual(3);
    }

    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");

    expect(contrast(await colorOf(focused, "outlineColor"), ground)).toBeGreaterThanOrEqual(3);
  }
});

test.describe("on a touch screen", () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true });

  test("every target is 44 px high and every field has 16 px text", async ({ page }) => {
    await page.goto("./?entry=components/button&state=gone");
    await expect(page.locator("#boot")).toHaveCount(0);
    await page.getByRole("button", { name: "Menu" }).click();

    const findShort = (selector) =>
      page
        .locator(selector)
        .evaluateAll((elements) =>
          elements
            .filter((element) => element.checkVisibility() && element.getBoundingClientRect().height < 43.5)
            .map((element) => element.outerHTML.slice(0, 80)),
        );

    expect(
      await findShort(
        "header button, .switch, nav a, nav summary, nav input, .notice button, .states button, " +
          ".panel summary, .options .dropdown, .options input[type=text], .joined input, .code button",
      ),
    ).toEqual([]);

    await page.getByRole("button", { name: "Menu" }).click();
    await openList(page);
    await expect(page.getByRole("option").first()).toBeVisible();
    expect(await findShort("[role=option]")).toEqual([]);

    const fields = page.locator("input[type=text], input[type=search]");
    const sizes = await fields.evaluateAll((elements) => elements.map((element) => getComputedStyle(element).fontSize));

    expect([...new Set(sizes)]).toEqual(["16px"]);

    await page.goto("./?entry=prototypes/sign-up");
    await expect(shownFrame(page).getByRole("button", { name: "Continue" })).toBeVisible();
    expect(await findShort(".view-bar button, .view-bar .button")).toEqual([]);

    await page.goto("./?entry=pages/orders");
    await followLink(shownFrame(page));
    const close = await shownFrame(page).getByRole("button", { name: "Close" }).boundingBox();

    expect(Math.min(close.width, close.height)).toBeGreaterThanOrEqual(43.5);
  });
});

test("Back, Restart and the scenarios work by keyboard, and Back takes focus with nowhere to go", async ({ page }) => {
  await page.goto("./?entry=prototypes/sign-up");

  const frame = shownFrame(page);
  const heading = frame.getByRole("heading", { level: 1 });
  const press = async (name) => {
    await page.getByRole("button", { name }).focus();
    await page.keyboard.press("Enter");
  };

  await goToPlan(page);
  await press("Back");
  await expect(heading).toHaveText("Your details");
  await expect(page.getByRole("button", { name: "Back" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Back" })).toHaveAttribute("aria-disabled", "true");

  await goToPlan(page);
  await press("Restart");
  await expect(heading).toHaveText("Your details");

  await press("Invited");
  await expect(frame.getByLabel("Name")).toHaveValue("Sam Reed");
});

test("what appears by itself is in an announced region, and takes no focus", async ({ page, serveFixture }) => {
  for (const [fixture, query, sign] of [
    ["failing", "?entry=gone", "#notices[role=status] p"],
    ["failing", "?entry=components/throws", "[role=status] > .failure"],
    ["broken", "", "#problems[role=status] details"],
  ]) {
    await page.goto(`${await serveFixture(fixture)}${query}`);

    await expect(page.locator(sign)).toBeVisible();
    await expect(page.locator("body")).toBeFocused();
  }
});

const running = (page) => page.evaluate(() => document.getAnimations().length);

test("with reduced motion nothing moves, and the loading words still show", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });

  const list = await holdBack(page, "**/manifest.json");
  const next = await holdBack(page, /sign-in\.html\?.*state=wrong/);

  await page.goto("./?entry=pages/sign-in");
  await expect(page.getByText("Loading the design system…")).toBeVisible();
  expect(await running(page)).toBe(0);

  list();
  await expect(shownFrame(page).getByLabel("Email")).toBeVisible();
  await page.getByRole("button", { name: "Wrong password" }).click();
  await expect(page.locator("main .preview")).toHaveClass(/busy/);
  expect(await running(page)).toBe(0);
  next();
});
