// The helper that every entry's page loads. It does what CONTRACT.md asks of a page: the theme, the
// state and the options, the screens of a prototype, live changes, links and forms that lead
// nowhere, and the marks that say whether the page drew. The page only draws.
//
//   import { preview } from "./kit/frame.js";
//   preview(({ state, screen, values, open }) => { ... });
import { findState, formatProblem, readChoices, readEntries, resolveValues } from "./entries.js";
import { makeNotice } from "./notice.js";

/**
 * What to draw.
 *
 * @typedef {{ entry: string, state: string, screen: string, values: Record<string, string | boolean>,
 *   open: (screen: string) => void }} View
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

// The reader brings the focus into a framed page, by a press or by Tab, and only then may its script
// move it. A page that draws anew would else take it from the field that the reader types in.
function guardFocus(outerPage) {
  // A page may cancel a press, as a menu's button does, and then the press brings no focus itself.
  // A click counts too, since a screen reader may send one with no press before it.
  const takeFocus = window.focus.bind(window);
  const enter = (event) => {
    if (event.isTrusted && !document.hasFocus()) takeFocus();
  };

  // While capturing, so that the page's own handlers may move the focus.
  addEventListener("pointerdown", enter, true);
  addEventListener("click", enter, true);

  // These only move the focus, so they are left out.
  const movers = [
    [HTMLElement.prototype, "focus"],
    [SVGElement.prototype, "focus"],
    [HTMLInputElement.prototype, "select"],
    [HTMLTextAreaElement.prototype, "select"],
    [window, "focus"],
  ];
  // These show something too, so they run, and the focus goes back.
  const openers = [
    [HTMLDialogElement.prototype, "show"],
    [HTMLDialogElement.prototype, "showModal"],
    [HTMLElement.prototype, "showPopover"],
    [HTMLElement.prototype, "togglePopover"],
  ];

  for (const [owner, name] of movers) {
    const move = owner[name];

    owner[name] = function (...given) {
      if (document.hasFocus()) move.apply(this, given);
    };
  }

  for (const [owner, name] of openers) {
    const open = owner[name];

    owner[name] = function (...given) {
      const held = document.hasFocus() ? null : outerPage.activeElement;
      const result = open.apply(this, given);

      held?.focus({ preventScroll: true });

      return result;
    };
  }
}

// Null for a page opened alone, and for one that a page of another origin holds.
if (window.frameElement) guardFocus(window.frameElement.ownerDocument);

// Registered when the module loads, so that an error of the page's own script is caught too.
addEventListener("error", (event) => {
  // The browser raises this as an error when sizes settle one frame late, and nothing is broken.
  if (!event.error && event.message.startsWith("ResizeObserver loop")) return;
  fail(event.error ?? event.message);
});
addEventListener("unhandledrejection", (event) => fail(event.reason));

/** The entry of this id, from the list, which is found from this file and so under any path. */
export async function readEntry(id) {
  const response = await fetch(new URL("../manifest.json", import.meta.url));

  if (!response.ok) throw new Error("The list of entries did not load.");

  const { entries, problems } = readEntries(await response.json());
  const entry = entries.find((candidate) => candidate.id === id);

  if (entry) return entry;

  const problem = problems.find((candidate) => candidate.id === id);

  throw new Error(problem ? formatProblem(problem) : `The list has no entry “${id ?? ""}”.`);
}

// A link or a form of an entry never leaves it. They are heard on the window, after the page's own
// handlers, so that what the page handled itself is left alone.
function keepInPage(notice, openScreen) {
  const follow = (event) => {
    // Of the other buttons, only the middle one follows a link.
    if (event.defaultPrevented || (event.type === "auxclick" && event.button !== 1)) return;

    // The path, since a link in a shadow tree is not the event's target.
    const link = event.composedPath().find((node) => node.matches?.(":any-link"));

    if (!link) return;

    // An old drawing may still carry the address under the name that came before.
    const href = link.getAttribute("href") ?? link.getAttribute("xlink:href");

    if (href.startsWith("#") && openScreen(href.slice(1))) return event.preventDefault();
    // These stay in the page by themselves.
    if (href.startsWith("#") || /^\s*javascript:/i.test(href)) return;
    event.preventDefault();
    notice.show(link, `This link would go to ${href}.`);
  };

  addEventListener("click", follow);
  addEventListener("auxclick", follow);
  addEventListener("submit", (event) => {
    const method = event.submitter?.getAttribute("formmethod") ?? event.target.getAttribute("method");

    // A dialog's form sends nothing, and closes its dialog.
    if (method?.toLowerCase() !== "dialog") event.preventDefault();
  });
}

/**
 * Draws the entry that the address names, then again on every change of theme, options or screen.
 *
 * @param {(view: View) => void | Promise<void>} [draw]
 */
export async function preview(draw = () => {}) {
  const query = new URLSearchParams(location.search);
  const notice = makeNotice();
  const setTheme = (theme) => {
    page.dataset.theme = theme;
    notice.setTheme(theme);
  };
  let screens = [];
  let open;

  // Before any wait, so that a dark reader sees no light flash.
  setTheme(query.get("theme") ?? "light");
  // From the start, so that a press before the list is read leads nowhere too.
  keepInPage(notice, (name) => {
    if (!screens.includes(name)) return false;
    open(name);

    return true;
  });

  try {
    const entry = await readEntry(query.get("entry"));
    const state = findState(entry, query.get("state")).id;
    const unknown = (name) => `“${name}” is not a screen of this prototype.`;
    const back = [];
    let screen = query.get("screen") ?? entry.screens?.[0] ?? "";
    let chosen = readChoices(query);

    if (screen && !entry.screens?.includes(screen)) throw new Error(unknown(screen));

    const show = () => draw({ entry: entry.id, state, screen, values: resolveValues(entry, state, chosen), open });
    const first = Promise.resolve().then(show);
    // One draw at a time, so that a slow one cannot finish over a newer one.
    let latest = first;
    const redraw = () => (latest = latest.then(show).catch(report));
    const move = (next) => {
      screen = next;
      page.toggleAttribute("data-preview-back", back.length > 0);
      notice.clear();
      scrollTo(0, 0);
      redraw();
    };

    open = (name) => {
      if (!screens.includes(name)) return report(new Error(unknown(name)));
      if (name === screen) return;
      back.push(screen);
      move(name);
    };
    // Only now can a link open a screen.
    screens = entry.screens ?? [];
    addEventListener("message", (event) => {
      if (event.origin !== location.origin) return;
      if (event.data?.type === "preview:back" && back.length > 0) move(back.pop());
      if (event.data?.type !== "preview:update") return;
      setTheme(event.data.theme);
      chosen = event.data.values;
      redraw();
    });

    await first;
    if (!page.hasAttribute("data-preview-error")) page.setAttribute("data-preview-ready", "");
  } catch (error) {
    report(error);
  }
}
