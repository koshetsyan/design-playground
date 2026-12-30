// Compares one entry with a page of the running project, point by point.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { firstLine, openDrawer, openPage, PICTURE, settle } from "./draw.mjs";
import { checkChoices, chooseEntries, describeView, listReasons, nameView, THEMES } from "./views.mjs";

const QUIET_MS = 5000;

/** What the session file holds. */
async function readSession(browser, file) {
  try {
    const context = await browser.newContext({ storageState: file });

    await context.close();

    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    // The lines after the first hold what is wrong with the file.
    const reason = error.message.replace(/\s+/g, " ");

    throw new Error(`The session cannot be read: ${reason}`, { cause: error });
  }
}

// A trailing slash alone does not make another page.
const readPath = (address) => new URL(address).pathname.replace(/\/+$/, "");

/**
 * The picture of the project's own page, and what the browser holds after the visit when a session
 * went in. A sign-in may work once, so the next visit starts from this.
 */
async function shootPage(browser, address, view) {
  const page = await openPage(browser, view);

  try {
    const response = await page.goto(address).catch((error) => {
      const reason = firstLine(error.message).replace(/^page\.goto: | at .*$/g, "");

      throw new Error(`The address does not answer: ${address} (${reason}).`, { cause: error });
    });

    if (response?.status() >= 400) throw new Error(`The address answers ${response.status()}: ${address}.`);
    // A page that keeps a request open is pictured as it stands.
    await page.waitForLoadState("networkidle", { timeout: QUIET_MS }).catch(() => {});
    await settle(page).catch(() => {});

    // Such as a sign-in page. Its picture would pass for the page that was asked for.
    if (readPath(page.url()) !== readPath(address)) {
      throw new Error(
        `The address ${address} led to ${page.url()}. Sign in again for a new session, or give the ` +
          `address that the page ends on.`,
      );
    }

    const picture = await page.screenshot(PICTURE);
    const session = view.session && (await page.context().storageState({ indexedDB: true }));

    return { picture, session };
  } finally {
    await page.context().close();
  }
}

// Runs in a blank page. The canvas has the larger width and height, so that a point that only one
// picture has differs. The difference is the first picture with the differing points in red.
async function findDifference(pictures) {
  const images = await Promise.all(
    pictures.map(async (data) => {
      const image = new Image();

      image.src = `data:image/png;base64,${data}`;
      await image.decode();

      return image;
    }),
  );
  const canvas = document.createElement("canvas");

  canvas.width = Math.max(...images.map((image) => image.width));
  canvas.height = Math.max(...images.map((image) => image.height));

  const context = canvas.getContext("2d", { willReadFrequently: true });
  const [first, second] = images.map((image) => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);

    return context.getImageData(0, 0, canvas.width, canvas.height);
  });
  // A whole point is four bytes, read as one number.
  const points = new Uint32Array(first.data.buffer);
  const others = new Uint32Array(second.data.buffer);
  let differing = 0;

  for (let at = 0; at < points.length; at += 1) {
    if (points[at] === others[at]) continue;
    differing += 1;
    first.data.set([255, 0, 0, 255], at * 4);
  }

  context.putImageData(first, 0, 0);

  return { share: differing / points.length, picture: canvas.toDataURL("image/png").split(",")[1] };
}

function formatShare(share) {
  if (share === 0 || share === 1) return `${share * 100}%`;

  return share < 0.001 ? "less than 0.1%" : `${(share * 100).toFixed(1)}%`;
}

/** Writes the three pictures of one view and says how much differs. */
async function compareView({ browser, blank, out }, { address, session, signedIn }, view, page) {
  const entryPicture = await page.screenshot(PICTURE);
  const visit = await shootPage(browser, address, { ...view, session: signedIn });
  const pagePicture = visit.picture;

  // Saved at once, so that the file works for the next run even if a later view fails.
  if (session) await writeFile(session, JSON.stringify(visit.session, null, 2));

  const { share, picture } = await blank.evaluate(
    findDifference,
    [entryPicture, pagePicture].map((data) => data.toString("base64")),
  );
  const start = path.join(out, nameView(view));
  const files = { entry: entryPicture, page: pagePicture, difference: Buffer.from(picture, "base64") };

  for (const [name, data] of Object.entries(files)) await writeFile(`${start}--${name}.png`, data);

  console.log(`${describeView(view)}: ${formatShare(share)} of points differ`);
  console.log(`  ${start}--{${Object.keys(files).join(",")}}.png`);

  return visit.session;
}

export async function compareEntry(settings) {
  const { folder, list, id, state, screen, values, widths = list.widths, themes = THEMES, session } = settings;
  const [entry] = chooseEntries(list, [id]);

  // The entry is wrong in the list, so it cannot be drawn.
  if (!entry) return 1;
  const listOne = (name) => (name === undefined ? undefined : [name]);

  checkChoices([entry], { states: listOne(state), screens: listOne(screen), values });

  const chosen = {
    entry,
    state: state ?? entry.states[0].id,
    screen: screen ?? entry.screens?.[0] ?? "",
    values,
  };
  const out = path.resolve(settings.out);
  const drawer = await openDrawer({ folder });
  let exitCode = 0;

  try {
    let signedIn = session && (await readSession(drawer.browser, session));

    await mkdir(out, { recursive: true });

    const blank = await drawer.browser.newPage();
    const tools = { browser: drawer.browser, blank, out };

    for (const width of widths) {
      for (const theme of themes) {
        const view = { ...chosen, width, theme };
        const { page, failure, errors } = await drawer.drawEntry(entry, view);

        if (failure === null) {
          signedIn = await compareView(tools, { ...settings, signedIn }, view, page);
        } else {
          exitCode = 1;
          console.log(`${describeView(view)}: did not draw: ${listReasons(failure, errors).join("; ")}`);
        }

        await page.context().close();
      }
    }
  } finally {
    await drawer.close();
  }

  return exitCode;
}
