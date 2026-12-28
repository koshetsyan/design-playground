import { expect, holdBack, shownFrame, test } from "../support/playground.js";

const panel = (page) => page.locator("main .failure");
const retry = (page) => page.getByRole("button", { name: "Try again" });

test("a list that does not load says why, and can be tried again", async ({ page }) => {
  await page.route("**/manifest.json", (route) => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto("./");

  await expect(page.locator("#boot-text")).toHaveText("The list of entries did not load");
  await expect(page.locator("#boot-reason")).toHaveText("The server answered 503.");

  await retry(page).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("All components");
});

test("an entry that fails says why, as text, and the rest keeps working", async ({ page, serveFixture }) => {
  const address = await serveFixture("failing");

  await page.goto(`${address}?entry=components/throws`);

  await expect(panel(page)).toContainText("This entry did not load.");
  await expect(panel(page)).toContainText("<b>Broken</b> on purpose.");
  await expect(panel(page).locator("b")).toHaveCount(0);
  await expect(panel(page).getByRole("link", { name: "Open alone" })).toHaveAttribute(
    "href",
    "throws.html?entry=components%2Fthrows&state=default&theme=light",
  );

  // Another state of the same entry is a new try.
  await page.getByRole("button", { name: "Works" }).click();
  await expect(shownFrame(page).getByText("Drawn")).toBeVisible();
  await expect(panel(page)).toHaveCount(0);

  await page.getByRole("link", { name: "Missing" }).click();
  await expect(panel(page)).toContainText("No such file: /gone.html.");
});

test("“Try again” loads the entry anew", async ({ page, serveFixture }) => {
  await page.goto(`${await serveFixture("failing")}?entry=components/flaky`);

  await retry(page).click();

  await expect(shownFrame(page).getByText("Drawn")).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
});

test("a change that a page fails on shows the panel, and the next change loads anew", async ({
  page,
  serveFixture,
}) => {
  await page.goto(`${await serveFixture("failing")}?entry=components/late`);
  await expect(shownFrame(page).getByText("Drawn")).toBeVisible();

  await page.getByLabel("loud").check();
  await expect(panel(page)).toContainText("Too loud.");
  // It opens what failed, the change included.
  await expect(panel(page).getByRole("link", { name: "Open alone" })).toHaveAttribute("href", /c\.loud=true/);

  await page.getByLabel("loud").uncheck();
  await expect(shownFrame(page).getByText("Drawn")).toBeVisible();
});

test("a page that never says it is ready fails after the time limit", async ({ page, serveFixture }) => {
  const address = await serveFixture("failing");

  await page.clock.install();
  await page.goto(`${address}?entry=components/silent`);
  await expect(page.locator("main iframe.pending")).toBeAttached();

  await page.clock.fastForward(14_000);
  await expect(panel(page)).toHaveCount(0);

  await page.clock.fastForward(2_000);
  await expect(panel(page)).toContainText("It did not say it was ready within 15 seconds.");
});

test("a card whose thumbnail fails says so, and still opens", async ({ page, serveFixture }) => {
  await page.goto(await serveFixture("failing"));

  const card = page.locator("main .tile").filter({ hasText: "Throws" });

  await expect(card).toContainText("Did not load");
  await card.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Throws");
});

test("of two quick choices, the last one is shown", async ({ page, serveFixture }) => {
  await page.goto(`${await serveFixture("failing")}?entry=components/good`);
  await expect(shownFrame(page).getByText("State one")).toBeVisible();

  const release = await holdBack(page, /good\.html\?.*state=two/);

  await page.getByRole("button", { name: "Two" }).click();
  await page.getByRole("button", { name: "Three" }).click();
  await expect(shownFrame(page).getByText("State three")).toBeVisible();
  release();

  await expect(page.locator("main iframe")).toHaveCount(1);
  await expect(shownFrame(page).getByText("State three")).toBeVisible();
});

test("a choice made while a load fails is drawn all the same", async ({ page, serveFiles }) => {
  const entry = {
    id: "components/picky",
    kind: "component",
    title: "Picky",
    about: "Made up for a test.",
    frame: "picky.html",
    states: [{ id: "default", title: "Default" }],
    controls: { letter: { kind: "select", about: "Which.", options: ["a", "b"], initial: "a" } },
  };
  const address = await serveFiles({
    "manifest.json": { entries: [entry] },
    "gate.txt": "open",
    // It fails for “a” alone, and only once the test lets it.
    "picky.html": `<!doctype html><p></p>
      <script type="module">
        import { preview } from "./kit/frame.js";
        preview(async ({ values }) => {
          if (values.letter === "a") {
            await fetch("gate.txt");
            throw new Error("No “a” here.");
          }
          document.querySelector("p").textContent = "Drawn " + values.letter;
        });
      </script>`,
  });
  const release = await holdBack(page, /gate\.txt/);

  // Through the menu, since at a first load the cover is over the options.
  await page.goto(`${address}?entry=components/gone`);
  await page.getByRole("navigation").getByRole("link", { name: "Picky" }).click();
  await expect(page.locator("main iframe.pending")).toBeAttached();
  await page.getByRole("radio", { name: "b" }).check();
  release();

  await expect(shownFrame(page).getByText("Drawn b")).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
});

test("a page that fails when a changed option is drawn says why", async ({ page, serveFiles }) => {
  const entry = {
    id: "components/once",
    kind: "component",
    title: "Once",
    about: "Made up for a test.",
    frame: "once.html",
    states: [{ id: "default", title: "Default" }],
    controls: { letter: { kind: "select", about: "Which.", options: ["a", "b"], initial: "a" } },
  };
  const address = await serveFiles({
    "manifest.json": { entries: [entry] },
    // It would draw “b” in a new load, which must not hide that it fails here.
    "once.html": `<!doctype html><p></p>
      <script type="module">
        import { preview } from "./kit/frame.js";
        let draws = 0;
        preview(() => {
          if (++draws > 1) throw new Error("It draws once only.");
          document.querySelector("p").textContent = "Drawn";
        });
      </script>`,
  });

  await page.goto(`${address}?entry=components/once`);
  await expect(shownFrame(page).getByText("Drawn")).toBeVisible();
  await page.getByRole("radio", { name: "b" }).check();

  await expect(panel(page)).toContainText("It draws once only.");
});

test("a late failure of the shown frame leaves the one on its way alone", async ({ page, serveFixture }) => {
  await page.goto(`${await serveFixture("failing")}?entry=components/good`);
  await expect(shownFrame(page).getByText("State one")).toBeVisible();

  const release = await holdBack(page, /good\.html\?.*state=two/);

  await page.getByRole("button", { name: "Two" }).click();
  await shownFrame(page)
    .locator("html")
    .evaluate((root) => root.setAttribute("data-preview-error", "Late."));
  release();

  await expect(shownFrame(page).getByText("State two")).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
});
