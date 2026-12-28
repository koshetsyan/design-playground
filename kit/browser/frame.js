// The helper that every entry's page loads. It does what CONTRACT.md asks of a page: the theme, the
// state and the options, live changes, and the marks that say whether the page drew. The page only
// draws.
//
//   import { preview } from "./kit/frame.js";
//   preview(({ state, values }) => { ... });
import { findState, formatProblem, readChoices, readEntries, resolveValues } from "./entries.js";

/**
 * What to draw.
 *
 * @typedef {{ entry: string, state: string, values: Record<string, string | boolean> }} View
 */

const page = document.documentElement;

/** Marks the page as failed. The first reason stays. */
function fail(reason) {
  if (page.hasAttribute("data-preview-error")) return;

  const text = String(reason?.message ?? reason) || "The page failed with no message.";

  page.setAttribute("data-preview-error", text);
}

function report(error) {
  console.error(error);
  fail(error);
}

// Registered when the module loads, so that an error of the page's own script is caught too.
addEventListener("error", (event) => {
  // The browser raises this as an error when sizes settle one frame late, and nothing is broken.
  if (!event.error && event.message.startsWith("ResizeObserver loop")) return;
  fail(event.error ?? event.message);
});
addEventListener("unhandledrejection", (event) => fail(event.reason));

// The list is found from this file, so that it is found under any path.
async function readEntry(id) {
  const response = await fetch(new URL("../manifest.json", import.meta.url));

  if (!response.ok) throw new Error("The list of entries did not load.");

  const { entries, problems } = readEntries(await response.json());
  const entry = entries.find((candidate) => candidate.id === id);

  if (entry) return entry;

  const problem = problems.find((candidate) => candidate.id === id);

  throw new Error(problem ? formatProblem(problem) : `The list has no entry “${id ?? ""}”.`);
}

/**
 * Draws the entry that the address names, then again on every change of theme or options.
 *
 * @param {(view: View) => void | Promise<void>} [draw]
 */
export async function preview(draw = () => {}) {
  const query = new URLSearchParams(location.search);

  // Before any wait, so that a dark reader sees no light flash.
  page.dataset.theme = query.get("theme") ?? "light";

  try {
    const entry = await readEntry(query.get("entry"));
    const state = findState(entry, query.get("state")).id;
    let chosen = readChoices(query);
    const show = () => draw({ entry: entry.id, state, values: resolveValues(entry, state, chosen) });
    const first = Promise.resolve().then(show);
    // One draw at a time, so that a slow one cannot finish over a newer one.
    let latest = first;

    addEventListener("message", (event) => {
      if (event.origin !== location.origin || event.data?.type !== "preview:update") return;
      page.dataset.theme = event.data.theme;
      chosen = event.data.values;
      latest = latest.then(show).catch(report);
    });

    await first;
    if (!page.hasAttribute("data-preview-error")) page.setAttribute("data-preview-ready", "");
  } catch (error) {
    report(error);
  }
}
