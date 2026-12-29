import { dropdown, expect, holdBack, pick, shownFrame, test } from "../support/playground.js";

const option = (page, name) => page.locator(".option").filter({ has: page.locator(`code:text-is("${name}")`) });
const radio = (page, name) => page.getByRole("radio", { name, exact: true });
const loud = (page) => page.getByRole("switch", { name: "loud" });
const state = (page, name) => page.getByRole("button", { name, exact: true });
const words = (page) => page.getByRole("textbox", { name: "words" });
const said = (page) => page.locator("#announcements");
const code = (page) => page.locator("main .code code");
const drawn = (page) => shownFrame(page).locator("[data-preview-content]");
const values = (change) =>
  JSON.stringify({ words: "Free words", loud: false, tone: "plain", size: "medium", ...change });

async function openHeld(page, serveFixture, more = "") {
  await page.goto(`${await serveFixture("options")}?entry=components/held${more}`);
  await expect(drawn(page)).toContainText("words");
}

test("the page reads states, options, one prototype and code, and each option says what it does", async ({
  page,
  serveFixture,
}) => {
  await openHeld(page, serveFixture);

  const parts = [".states", ".options", ".preview", ".code"].map((part) => page.locator(`main ${part}`));
  const tops = await Promise.all(parts.map(async (part) => (await part.boundingBox()).y));

  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  await expect(page.locator("main iframe")).toHaveCount(1);
  await expect(page.locator(".option .about")).toHaveText([
    "What it says.",
    "Says it loudly.",
    "Its voice.",
    "How big it is.",
  ]);

  // A boolean is a switch, up to four values are joined buttons, and more are a dropdown.
  await expect(loud(page)).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "tone" }).getByRole("radio")).toHaveCount(3);
  await expect(dropdown(page, "size")).toBeVisible();
});

test("each value of each option reaches the prototype and the code with no load", async ({ page, serveFixture }) => {
  await openHeld(page, serveFixture);
  await drawn(page).evaluate(() => (window.isSameLoad = true));

  const shows = async (change, snippet) => {
    await expect(drawn(page)).toHaveText(values(change));
    await expect(code(page)).toHaveText(snippet);
  };

  await words(page).fill("Hello");
  await shows({ words: "Hello" }, '<part words="Hello" tone="plain">');
  await words(page).fill("Free words");

  await loud(page).check();
  await shows({ loud: true }, '<part words="Free words" loud tone="plain">');
  await loud(page).uncheck();
  await shows({}, '<part words="Free words" tone="plain">');

  for (const tone of ["warm", "cold", "plain"]) {
    await radio(page, tone).check();
    await shows({ tone }, `<part words="Free words" tone="${tone}">`);
  }

  for (const size of ["tiny", "small", "large", "huge", "medium"]) {
    await pick(page, "size", size);
    await shows({ size }, `<part words="Free words" tone="plain"${size === "huge" ? " very" : ""}>`);
  }

  expect(await drawn(page).evaluate(() => window.isSameLoad)).toBe(true);
});

test("a state holds its options: they show its values, say why and stay", async ({ page, serveFixture }) => {
  await openHeld(page, serveFixture);
  await words(page).fill("Mine");
  await radio(page, "cold").check();
  await state(page, "Set").click();

  const held = { words: "Held words", loud: true, tone: "warm", size: "huge" };
  const why = (name) => `${name}: Set by the state “Set”.`;

  await expect(drawn(page)).toHaveText(values(held));
  await expect(code(page)).toHaveText('<set words="Held words" size="huge">');
  await expect(page.locator(".state-lines p.shown")).toHaveText(
    "Values of its own. This state sets words, loud, tone and size. Pick “As chosen” to change them.",
  );
  await expect(page.locator(".held-tag")).toHaveText(Array(4).fill("Set by state"));
  await expect(option(page, "tone").locator(".about")).toHaveText("Its voice.");

  await words(page).click();
  await expect(said(page)).toHaveText(why("words"));
  await words(page).press("x");
  await words(page).press("Backspace");
  await expect(words(page)).toHaveValue("Held words");

  // Playwright takes what is marked as disabled for unable to be pressed, so the press is forced.
  await loud(page).click({ force: true });
  await expect(said(page)).toHaveText(why("loud"));
  await loud(page).press("Space");
  await expect(loud(page)).toBeChecked();

  await radio(page, "plain").click({ force: true });
  await expect(said(page)).toHaveText(why("tone"));
  await radio(page, "warm").press("ArrowRight");
  await expect(radio(page, "warm")).toBeChecked();
  await expect(radio(page, "warm")).toBeFocused();

  await dropdown(page, "size").click({ force: true });
  await expect(said(page)).toHaveText(why("size"));
  await dropdown(page, "size").press("ArrowDown");
  await expect(dropdown(page, "size")).toBeFocused();
  await expect(page.getByRole("option")).toHaveCount(0);

  for (const control of [loud(page), radio(page, "warm"), dropdown(page, "size")]) {
    await expect(control).toHaveAttribute("aria-disabled", "true");
    await control.focus();
    await expect(control).toBeFocused();
  }

  await expect(drawn(page)).toHaveText(values(held));

  await state(page, "As chosen").click();
  await expect(drawn(page)).toHaveText(values({ words: "Mine", tone: "cold" }));
  await expect(words(page)).toHaveValue("Mine");
  await expect(radio(page, "cold")).toBeChecked();
  await expect(page.locator(".held-tag").first()).toBeHidden();
  await expect(page.locator(".state-lines p.shown")).toHaveText("Every option is yours to change.");
});

test("a state that shows every value marks those options alone", async ({ page, serveFixture }) => {
  await openHeld(page, serveFixture, "&state=every");

  await expect(page.locator(".state-lines p.shown")).toHaveText("This state shows every value of tone and size.");
  await expect(option(page, "tone").locator(".held-tag")).toHaveText("All shown");
  await expect(dropdown(page, "size")).toHaveText("all");
  await expect(page.locator(".option.held")).toHaveCount(2);

  await dropdown(page, "size").click({ force: true });
  await expect(said(page)).toHaveText("size: The state “Every value” shows every value.");
});

test("an option changed while a state loads is in the frame", async ({ page, serveFixture }) => {
  await openHeld(page, serveFixture);

  const release = await holdBack(page, /echo\.html\?.*state=every/);

  await state(page, "Every value").click();
  await words(page).fill("Late words");
  release();

  await expect(page.locator("main iframe")).toHaveCount(1);
  await expect(drawn(page)).toHaveText(values({ words: "Late words" }));
});

test.describe("in a narrow window", () => {
  test.use({ viewport: { width: 320, height: 900 } });

  test("a change of state or option moves nothing above the code", async ({ page, serveFixture }) => {
    await openHeld(page, serveFixture);

    const fixed = page.locator(".states button, .option, .option code, .about, main .preview");
    // From the top of the card, since the page scrolls to what is pressed.
    const places = () =>
      fixed.evaluateAll((elements) =>
        elements.map((element) => {
          const card = element.closest(".card").getBoundingClientRect();
          const box = element.getBoundingClientRect();

          return [box.x, box.y - card.y, box.width].map(Math.round).join(" ");
        }),
      );
    const first = await places();

    for (const act of [
      () => state(page, "Set").click(),
      () => state(page, "Every value").click(),
      () => state(page, "As chosen").click(),
      () => pick(page, "size", "huge"),
      () => radio(page, "cold").check(),
      () => loud(page).check(),
    ]) {
      await act();
      await expect(page.locator("main iframe")).toHaveCount(1);
      expect(await places()).toEqual(first);
    }
  });
});

test("what floats above the page, inside the entry's height, is not cut off", async ({ page, serveFixture }) => {
  await page.goto(`${await serveFixture("options")}?entry=components/floating`);

  const panel = await shownFrame(page).getByRole("list").boundingBox();
  const frame = await page.locator("main iframe").boundingBox();

  expect(panel.y + panel.height).toBeLessThanOrEqual(frame.y + frame.height);
});
