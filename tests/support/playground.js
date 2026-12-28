// The browser tests' `test`: each worker serves the example on a port of its own.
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
  // Serves files made for one test, and gives the address.
  serveFiles: async ({}, use) => {
    const cleanups = [];
    const context = { after: (cleanup) => cleanups.push(cleanup) };

    await use(async (files) => {
      const server = await startServer({ folder: await makeFolder(context, files), port: 0 });

      context.after(server.close);

      return server.address;
    });
    for (const cleanup of cleanups.reverse()) await cleanup();
  },
});

export { expect } from "@playwright/test";
