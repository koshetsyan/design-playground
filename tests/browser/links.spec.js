// What a link and a form of an entry do: they lead nowhere, and the page says where a link would go.
import { expect, test } from "../support/playground.js";

const PAGE = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Links</title></head>
  <body>
    <a href="/settings">Settings</a>
    <a href="https://example.com/new" target="_blank">New tab</a>
    <a href="/a?x=<b>bold</b>">Markup</a>
    <a href="#below">Below</a>
    <a href="/handled" id="handled">Handled</a>
    <form action="/send"><input name="word" aria-label="Word" /><button>Send</button></form>
    <dialog id="plain" open><form method="dialog"><button>Done</button></form></dialog>
    <button id="ask">Ask</button>
    <dialog id="modal"><a href="/terms">Terms</a></dialog>
    <p id="below">Below</p>
    <script type="module">
      import { preview } from "./kit/frame.js";

      document.querySelector("#handled").onclick = (event) => {
        event.preventDefault();
        event.target.textContent = "Handled it";
      };
      document.querySelector("#ask").onclick = () => document.querySelector("#modal").showModal();
      preview();
    </script>
  </body>
</html>`;

const ENTRY = { id: "pages/links", kind: "page", title: "Links", about: "Links.", frame: "links.html" };

/** Opens the page alone, and gives everything that it asks for from then on. */
async function openAlone(page, serveFiles) {
  const manifest = { entries: [{ ...ENTRY, states: [{ id: "default", title: "Default" }] }] };
  const address = await serveFiles({ "manifest.json": manifest, "links.html": PAGE });
  const asked = [];

  await page.goto(`${address}links.html?entry=pages/links`);
  await expect(page.locator("html")).toHaveAttribute("data-preview-ready", "");
  page.on("request", (request) => asked.push(request.url()));
  page.context().on("page", (opened) => asked.push(opened.url()));

  return asked;
}

const notice = (page) => page.locator("preview-notice [role=status]");
const link = (page, name) => page.getByRole("link", { name });

test("a link and a form go nowhere, and a notice says where a link would go", async ({ page, serveFiles }) => {
  const asked = await openAlone(page, serveFiles);
  const address = page.url();

  await expect(notice(page)).toBeEmpty();

  await link(page, "Settings").click();
  await expect(notice(page)).toContainText("This link would go to /settings.");

  await link(page, "New tab").click();
  await expect(notice(page)).toContainText("This link would go to https://example.com/new.");
  await expect(notice(page)).not.toContainText("/settings");

  await page.getByRole("button", { name: "Close" }).click();
  await expect(notice(page)).toBeEmpty();

  await link(page, "Markup").click({ button: "middle" });
  await expect(notice(page)).toContainText("This link would go to /a?x=<b>bold</b>.");
  await expect(page.locator("preview-notice b")).toHaveCount(0);

  await page.getByRole("button", { name: "Send" }).click();
  // A new tab or a sent form would show up by now.
  await page.waitForTimeout(500);

  expect(asked).toEqual([]);
  expect(page.url()).toBe(address);
});

test("a handled click, an in-page anchor and a dialog's form are left alone", async ({ page, serveFiles }) => {
  await openAlone(page, serveFiles);

  await link(page, "Handled").click();
  await expect(link(page, "Handled it")).toBeVisible();

  await link(page, "Below").click();
  await expect(page).toHaveURL(/#below$/);

  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.locator("#plain")).toBeHidden();
  await expect(notice(page)).toBeEmpty();

  // A modal dialog covers the rest of the page, and the notice still has to be read and closed.
  await page.getByRole("button", { name: "Ask" }).click();
  await link(page, "Terms").click();
  await expect(notice(page)).toContainText("This link would go to /terms.");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(notice(page)).toBeEmpty();
});
