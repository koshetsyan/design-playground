// The browser tests' `test`: each worker serves the example on a port of its own.
import { fileURLToPath } from "node:url";

import { test as base } from "@playwright/test";

import { startServer } from "../../kit/server.mjs";
import { EXAMPLE, makeFolder } from "./folder.mjs";

export const test = base.extend({
  playground: [
    async ({}, use) => {
      const server = await startServer({ folder: EXAMPLE, port: 0 });

      await use(server);
      await server.close();
    },
    { scope: "worker" },
  ],
  baseURL: ({ playground }, use) => use(playground.address),
  // Serves a folder for one test, and gives the address.
  serveFolder: async ({}, use) => {
    const servers = [];

    await use(async (folder) => {
      const server = await startServer({ folder, port: 0 });

      servers.push(server);

      return server.address;
    });
    for (const server of servers) await server.close();
  },
  // Serves one of the folders of tests/fixtures.
  serveFixture: ({ serveFolder }, use) =>
    use((name) => serveFolder(fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)))),
  // Makes a folder of files for one test.
  makeFiles: async ({}, use) => {
    const cleanups = [];
    const context = { after: (cleanup) => cleanups.push(cleanup) };

    await use((files) => makeFolder(context, files));
    for (const cleanup of cleanups.reverse()) await cleanup();
  },
  // Serves files made for one test.
  serveFiles: ({ makeFiles, serveFolder }, use) => use(async (files) => serveFolder(await makeFiles(files))),
});

/** The frame on show. The next one loads beside it, hidden, until it is drawn. */
export const shownFrame = (page) => page.locator("main iframe:not(.pending)").contentFrame();

/** Holds back every request for `pattern` until the returned function is called. */
export async function holdBack(page, pattern) {
  let release;
  const released = new Promise((resolve) => (release = resolve));

  await page.route(pattern, async (route) => {
    await released;
    await route.continue();
  });

  return release;
}

/** The button of a dropdown, by the name of what it chooses. */
export const dropdown = (page, name) => page.getByRole("button", { name: new RegExp(`^${name}:`) });

export async function pick(page, name, value) {
  await dropdown(page, name).click();
  await page.getByRole("option", { name: value, exact: true }).click();
}

export { expect } from "@playwright/test";
