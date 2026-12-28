// One view of one entry in Chromium, drawn and settled. The commands all draw this way, and read a
// page's marks as the workbench does, so that the two agree.
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import { makeFrameAddress, readyLimitMs } from "./browser/entries.js";
import { startServer } from "./server.mjs";

/** How a picture is taken, so that the same view gives the same one. */
export const PICTURE = { fullPage: true, animations: "disabled" };

export const LIMIT = `${readyLimitMs / 1000} seconds`;

export const firstLine = (text) => text.split("\n")[0];

async function launch() {
  try {
    return await chromium.launch();
  } catch (error) {
    // Playwright's own message names a command that a project may not have.
    const playwright = path.dirname(fileURLToPath(import.meta.resolve("playwright/package.json")));
    const install = `node "${path.join(playwright, "cli.js")}" install`;

    throw new Error(
      `Chromium did not start: ${firstLine(error.message)}\nInstall it with:\n  ${install} chromium\n` +
        `On Linux, this installs the system libraries too:\n  ${install} --with-deps chromium`,
      { cause: error },
    );
  }
}

/** A page in a context of its own, sized and colored for one view. */
export async function openPage(browser, { width, theme, session }) {
  const isPhone = width < 700;
  const context = await browser.newContext({
    viewport: { width, height: isPhone ? 844 : 900 },
    hasTouch: isPhone,
    reducedMotion: "reduce",
    colorScheme: theme,
    storageState: session,
  });

  return context.newPage();
}

/**
 * What a page is waited for, or an error with `reason` after the time limit. The clock is the
 * command's own, since Playwright's limits are not kept for a page whose script never stops.
 */
export async function inTime(waiting, reason) {
  let timer;
  const late = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error(reason)), readyLimitMs)));

  try {
    return await Promise.race([waiting, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Waits until the fonts and images of a page are in and two frames are painted. */
export function settle(page) {
  const painted = page.evaluate(async () => {
    // A lazy image below the window would never load, and the picture shows the whole page.
    for (const image of document.images) image.loading = "eager";
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });

  return inTime(painted, `Its fonts and images did not load within ${LIMIT}.`);
}

// Runs in the page. Nothing while the page has said neither.
function readMark() {
  const root = document.documentElement;
  const failure = root.getAttribute("data-preview-error");

  if (failure !== null) return { failure };

  return root.hasAttribute("data-preview-ready") ? { failure: null } : null;
}

/** Why the page did not draw, or null. */
async function waitForView(page) {
  const notReady = `It did not say it was ready within ${LIMIT}.`;
  // One limit for the wait and the read, since a page can stop answering between the two.
  const marked = page.waitForFunction(readMark, null, { timeout: 0 }).then((mark) => mark.jsonValue());
  const { failure } = await inTime(marked, notReady);

  if (failure !== null) return failure;
  await settle(page);

  // An error can still follow the ready mark.
  return (await inTime(page.evaluate(readMark), notReady)).failure;
}

/** The page's errors and console errors, in a list that fills as they come. */
function listErrors(page, address) {
  const errors = [];

  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() !== "error") return;

    const text = message.text();
    // The browser's text does not say which file failed to load.
    const failedFile = text.startsWith("Failed to load resource");
    // A file of the folder is named by its path alone.
    const file = failedFile ? ` (${message.location().url.replace(address, "/").split("?")[0]})` : "";

    errors.push(text + file);
  });

  return errors;
}

/**
 * Serves the folder on a free port and starts Chromium, once for a command. The caller of
 * `drawEntry` closes the context of the page it gets.
 */
export async function openDrawer({ folder }) {
  const browser = await launch();
  const server = await startServer({ folder, port: 0 });

  async function drawEntry(entry, view) {
    const page = await openPage(browser, view);
    const errors = listErrors(page, server.address);
    let failure;

    try {
      await page.goto(new URL(makeFrameAddress(entry, view), server.address).href, { waitUntil: "commit" });
      failure = await waitForView(page);
    } catch (error) {
      failure = firstLine(error.message);
    }

    return { page, failure, errors };
  }

  return {
    browser,
    drawEntry,
    close: async () => {
      await browser.close();
      await server.close();
    },
  };
}
