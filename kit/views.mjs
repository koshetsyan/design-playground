// Which views a command draws, and how one is named.
import { isChoice } from "./browser/entries.js";
import { firstLine } from "./draw.mjs";

export const THEMES = ["light", "dark"];

export const countOf = (number, word) => `${number} ${word}${number === 1 ? "" : "s"}`;

/** The entries with these ids, or all of them. An id of a wrong entry is known, and gives none. */
export function chooseEntries({ entries, problems }, ids) {
  const known = [...entries, ...problems].map((item) => item.id);
  const unknown = ids.find((id) => !known.includes(id));

  if (unknown !== undefined) throw new Error(`No entry has the id “${unknown}”. “list” shows the ids.`);

  return ids.length === 0 ? entries : entries.filter((entry) => ids.includes(entry.id));
}

function checkNames(entries, what, names, listNames) {
  const unknown = names?.find((name) => !entries.some((entry) => listNames(entry).includes(name)));

  if (unknown !== undefined) {
    throw new Error(`No chosen entry has the ${what} “${unknown}”. “list <folder> <id>” shows what an entry has.`);
  }
}

/** Refuses a state, a screen, an option or a value that no chosen entry has. */
export function checkChoices(entries, { states, screens, values }) {
  checkNames(entries, "state", states, (entry) => entry.states.map((state) => state.id));
  checkNames(entries, "screen", screens, (entry) => entry.screens ?? []);
  checkNames(entries, "option", Object.keys(values), (entry) => Object.keys(entry.controls ?? {}));

  for (const [name, value] of Object.entries(values)) {
    const controls = entries.flatMap((entry) => entry.controls?.[name] ?? []);

    if (!controls.some((control) => isChoice(control, value))) {
      throw new Error(`“${value}” is not a value of the option “${name}”. “list <folder> <id>” shows its values.`);
    }
  }
}

/** Each chosen state of each entry, with each chosen screen of a prototype. */
export const listViews = (entries, { states, screens } = {}) =>
  entries.flatMap((entry) =>
    entry.states
      .filter((state) => !states || states.includes(state.id))
      .flatMap((state) =>
        (entry.screens ?? [""])
          .filter((screen) => !screens || screens.includes(screen))
          .map((screen) => ({ entry, state: state.id, screen })),
      ),
  );

/** A view in words, for a line of output. */
export const describeView = ({ entry, state, screen, width, theme }) =>
  [entry.id, state, screen, width, theme].filter(Boolean).join(" ");

/** A view as the start of a file name. No id holds a `_`. */
export const nameView = ({ entry, state, screen, width, theme }) =>
  [entry.id.replaceAll("/", "_"), state, screen, `${width}-${theme}`].filter(Boolean).join("--");

// One line with no full stop, so that reasons can be joined into a line.
const shorten = (text) => firstLine(text).replace(/\.$/, "");

/** Why a view is at fault: its failure, then each error that says something else. */
export function listReasons(failure, errors) {
  const reason = failure === null ? null : shorten(failure);
  const others = errors.map(shorten).filter((line) => reason === null || !line.includes(reason));

  return [...new Set(reason === null ? others : [reason, ...others])];
}
