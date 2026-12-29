import { expect, shownFrame, test } from "../support/playground.js";

test("entries with a mistake are left out, and a panel says which and why, as text", async ({ page, serveFixture }) => {
  await page.goto(await serveFixture("broken"));

  const problems = page.locator("#problems");
  const rows = problems.locator("li");

  await expect(problems.locator("summary")).toHaveText("4 entries are left out.");
  await expect(rows).toHaveText([
    "components/untitled: title: must be a non-empty string",
    "components/marked: <b>bold</b>: is not a field of an entry",
    /^components\/twice: id: .*“First” and “<i>Second<\/i>”$/,
    /^components\/twice: id: /,
  ]);
  await expect(problems.locator("b, i")).toHaveCount(0);

  await problems.locator("summary").click();
  await expect(rows.first()).toBeHidden();

  await page.getByRole("link", { name: "Good", exact: true }).click();
  await expect(shownFrame(page).getByText("Drawn")).toBeVisible();
  await expect(problems.locator("summary")).toBeVisible();
});

test("a mistake that leaves out no entry is said too", async ({ page, serveFiles }) => {
  await page.goto(await serveFiles({ "manifest.json": { colour: "red", entries: [] } }));

  await expect(page.locator("#problems summary")).toHaveText("The list of entries has a mistake.");
  await expect(page.locator("#problems li")).toHaveText("colour: is not a field of the list");
});
