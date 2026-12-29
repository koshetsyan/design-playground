import { createServer, get } from "node:http";

import { expect, test } from "../support/playground.js";

/** A proxy that serves the playground under `/design`, taking that path off, as a reverse proxy does. */
async function startProxy(target) {
  const { hostname, port } = new URL(target);
  const outside = [];
  const proxy = createServer((request, response) => {
    if (!request.url.startsWith("/design/")) {
      outside.push(request.url);
      response.writeHead(404).end();

      return;
    }

    get({ hostname, port, path: request.url.slice("/design".length) }, (answer) => {
      response.writeHead(answer.statusCode, answer.headers);
      answer.pipe(response);
    });
  });

  await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));

  return {
    address: `http://127.0.0.1:${proxy.address().port}/design/`,
    outside,
    close: () => {
      proxy.closeAllConnections();
      proxy.close();
    },
  };
}

test("the workbench and an entry work under a path that a proxy takes off", async ({ page, playground }) => {
  const proxy = await startProxy(playground.address);
  const failed = [];

  page.on("requestfailed", (request) => failed.push(`${request.url()} ${request.failure().errorText}`));
  page.on("response", (response) => response.status() >= 400 && failed.push(`${response.url()} ${response.status()}`));

  try {
    await page.goto(proxy.address);
    await expect(page.locator("main .tile iframe:not(.pending)")).toHaveCount(1);

    await page
      .locator("main")
      .getByRole("link", { name: /Button/ })
      .click();

    const frame = page.locator("main iframe:not(.pending)").contentFrame();

    await expect(page).toHaveURL(/\/design\/\?entry=components%2Fbutton/);
    await expect(frame.getByRole("button", { name: "Save changes" })).toBeVisible();

    await page.goto(`${proxy.address}button.html?entry=components/button`);
    await expect(page.locator("html")).toHaveAttribute("data-preview-ready", "");

    await page.goto(`${proxy.address}?entry=prototypes/sketch`);
    await expect(frame.getByRole("img", { name: "Dashboard sketch" })).toBeVisible();

    expect(failed).toEqual([]);
    expect(proxy.outside.filter((url) => url !== "/favicon.ico")).toEqual([]);
  } finally {
    proxy.close();
  }
});
