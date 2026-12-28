// What an entry is, for the workbench, the frame helper and the commands. The browser and Node both
// import this module, so it has no dependency and touches neither a page nor the file system.

/** How long a page has to say that it is ready. */
export const readyLimitMs = 15_000;

const DEFAULT_TITLE = "Design system";
const DEFAULT_WIDTHS = [320, 390, 768, 1024, 1440];
const KINDS = ["foundation", "component", "page", "prototype"];
const CONTROL_KINDS = ["select", "boolean", "text"];

const LIST_FIELDS = ["title", "widths", "entries"];
const ENTRY_FIELDS = [
  ...["id", "kind", "title", "about", "group", "source", "code", "frame"],
  ...["image", "screens", "states", "controls", "props", "usage", "height", "thumbnail"],
];
const STATE_FIELDS = ["id", "title", "about", "code", "values", "every"];
const CONTROL_FIELDS = ["kind", "about", "initial"];
const OPTION_FIELDS = ["value", "color", "icon"];
const PROP_FIELDS = ["name", "type", "about"];

const ENTRY_ID = /^[a-z0-9-]+(\/[a-z0-9-]+)*$/;
// The id of a state or the name of a screen: both go into addresses and file names.
const SHORT_NAME = /^[a-z0-9-]+$/;
const CONTROL_NAME = /^\w+$/;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * @typedef {{ value: string, color?: string, icon?: string }} Option
 * @typedef {{ kind: "select" | "boolean" | "text", about: string, initial: string | boolean,
 *   options?: (string | Option)[] }} Control
 * @typedef {{ id: string, title: string, about?: string, code?: string,
 *   values?: Record<string, string | boolean>, every?: string[] }} State
 * @typedef {{ id: string, kind: "foundation" | "component" | "page" | "prototype", title: string, about: string,
 *   group?: string, source?: string, code?: string, frame?: string, image?: string, screens?: string[],
 *   states: State[],
 *   controls?: Record<string, Control>, props?: { name: string, type: string, about: string }[],
 *   usage?: string[], height?: number, thumbnail?: Record<string, string | boolean> }} Entry
 * @typedef {{ id: string, field: string, message: string }} Problem
 */

class Fault extends Error {
  constructor(field, message) {
    super(message);
    this.field = field;
  }
}

function check(holds, field, message) {
  if (!holds) throw new Fault(field, message);
}

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value !== "";
const isString = (value) => typeof value === "string";
const join = (path, name) => (path ? `${path}.${name}` : name);

/** An option of a select as an object, however the list writes it. */
export const toOption = (option) => (isString(option) ? { value: option } : option);

const listValues = (control) => control.options.map((option) => toOption(option).value);

function checkObject(value, path, fields, what) {
  check(isObject(value), path, "must be an object");

  const unknown = Object.keys(value).find((name) => !fields.includes(name));

  check(unknown === undefined, join(path, unknown), `is not a field of ${what}`);
}

function checkArray(value, path, checkItem) {
  check(Array.isArray(value), path, "must be an array");
  value.forEach((item, index) => checkItem(item, `${path}[${index}]`));
}

const checkRequired = (value, path) => check(isText(value), path, "must be a non-empty string");
const checkOptional = (value, path) => check(value === undefined || isString(value), path, "must be a string");

function fits(control, value) {
  if (control.kind === "boolean") return typeof value === "boolean";
  if (control.kind === "text") return isString(value);

  return listValues(control).includes(value);
}

function describeFit(control) {
  if (control.kind === "boolean") return "must be true or false";
  if (control.kind === "text") return "must be a string";

  return `must be one of ${listValues(control).join(", ")}`;
}

function checkOption(option, path) {
  if (isString(option)) return checkRequired(option, path);
  check(isObject(option), path, "must be a non-empty string or an object");
  checkObject(option, path, OPTION_FIELDS, "an option");
  checkRequired(option.value, `${path}.value`);
  if (option.color !== undefined) checkRequired(option.color, `${path}.color`);
  if (option.icon !== undefined) checkFile(option.icon, `${path}.icon`);
}

function checkControl(control, path) {
  check(isObject(control), path, "must be an object");
  check(CONTROL_KINDS.includes(control.kind), `${path}.kind`, `must be one of ${CONTROL_KINDS.join(", ")}`);

  const fields = control.kind === "select" ? [...CONTROL_FIELDS, "options"] : CONTROL_FIELDS;

  checkObject(control, path, fields, `a ${control.kind} control`);
  checkRequired(control.about, `${path}.about`);

  if (control.kind === "select") {
    checkArray(control.options, `${path}.options`, checkOption);
    check(control.options.length > 0, `${path}.options`, "must have at least one option");
  }

  check(fits(control, control.initial), `${path}.initial`, describeFit(control));
}

function checkControls(controls) {
  if (controls === undefined) return;
  check(isObject(controls), "controls", "must be an object");

  for (const [name, control] of Object.entries(controls)) {
    check(CONTROL_NAME.test(name), `controls.${name}`, "may hold only letters, digits and _ in its name");
    checkControl(control, `controls.${name}`);
  }
}

function checkValues(values, controls, path) {
  if (values === undefined) return;
  check(isObject(values), path, "must be an object");

  for (const [name, value] of Object.entries(values)) {
    check(Object.hasOwn(controls, name), `${path}.${name}`, "is not a control of the entry");
    check(fits(controls[name], value), `${path}.${name}`, describeFit(controls[name]));
  }
}

function checkStates(states, controls) {
  const ids = new Set();

  checkArray(states, "states", (state, path) => {
    checkObject(state, path, STATE_FIELDS, "a state");
    check(isString(state.id) && SHORT_NAME.test(state.id), `${path}.id`, "may hold only a-z, 0-9 and -");
    check(!ids.has(state.id), `${path}.id`, "is the id of another state of the entry");
    ids.add(state.id);
    checkRequired(state.title, `${path}.title`);
    checkOptional(state.about, `${path}.about`);
    checkOptional(state.code, `${path}.code`);
    checkValues(state.values, controls, `${path}.values`);

    if (state.every === undefined) return;
    checkArray(state.every, `${path}.every`, (name, at) => {
      check(Object.hasOwn(controls, name), at, "is not a control of the entry");
    });
  });
  check(states.length > 0, "states", "must have at least one state");
}

function checkProp(prop, path) {
  checkObject(prop, path, PROP_FIELDS, "a prop");

  for (const field of PROP_FIELDS) check(isString(prop[field]), `${path}.${field}`, "must be a string");
}

// A file of the folder: no address of another place, and no query of its own.
function checkFile(file, field) {
  checkRequired(file, field);
  check(!SCHEME.test(file), field, "must be a file of the folder, with no scheme");
  check(!file.startsWith("/"), field, "must not start with /");
  check(!/[?#]/.test(file), field, "must not hold ? or #");

  const parts = file.split("/").filter((part) => part !== "" && part !== ".");

  check(!parts.includes(".."), field, "must not hold ..");
  check(!file.endsWith("/"), field, "must name a file, not a folder");
  check(parts.length < 2 || parts[0] !== "kit", field, "must not be under kit/, which holds the tool's files");
}

/** What an entry shows: a page of its own, or a picture. */
function checkShown(entry) {
  if (entry.image === undefined) return checkFile(entry.frame, "frame");
  check(entry.frame === undefined, "image", "cannot be given together with frame");
  checkFile(entry.image, "image");
}

function checkScreens({ kind, screens, image }) {
  if (screens === undefined) return;
  check(kind === "prototype" && image === undefined, "screens", "is only for a prototype with a frame");
  const names = new Set();

  checkArray(screens, "screens", (name, path) => {
    check(isString(name) && SHORT_NAME.test(name), path, "may hold only a-z, 0-9 and -");
    check(!names.has(name), path, "is the name of another screen too");
    names.add(name);
  });
  check(screens.length > 0, "screens", "must have at least one screen");
}

function checkEntry(entry) {
  checkObject(entry, "", ENTRY_FIELDS, "an entry");
  check(KINDS.includes(entry.kind), "kind", `must be one of ${KINDS.join(", ")}`);
  checkRequired(entry.title, "title");
  checkRequired(entry.about, "about");
  checkOptional(entry.group, "group");
  checkOptional(entry.source, "source");
  checkOptional(entry.code, "code");
  checkShown(entry);
  checkScreens(entry);
  checkControls(entry.controls);
  checkStates(entry.states, entry.controls ?? {});
  if (entry.props !== undefined) checkArray(entry.props, "props", checkProp);
  if (entry.usage !== undefined) {
    checkArray(entry.usage, "usage", (line, path) => check(isString(line), path, "must be a string"));
  }
  check(
    entry.height === undefined || (Number.isFinite(entry.height) && entry.height >= 0),
    "height",
    "must be a number, 0 or more",
  );
  checkValues(entry.thumbnail, entry.controls ?? {}, "thumbnail");
}

function checkId(entry) {
  check(isObject(entry), "", "must be an object");
  check(isString(entry.id) && ENTRY_ID.test(entry.id), "id", "may hold only a-z, 0-9, - and / between parts");
}

// An entry with no id, or no title, to name it is named by its place in the list.
const nameEntry = (entry, index) => (isText(entry?.id) ? entry.id : `entries[${index}]`);
const describeEntry = (entry, index) => (isText(entry.title) ? `“${entry.title}”` : `entries[${index}]`);

/** The first wrong field of one entry, or nothing. */
function findProblem(entry, index, all) {
  try {
    checkId(entry);

    const same = all.flatMap((other, at) => (other?.id === entry.id ? [describeEntry(other, at)] : []));

    check(same.length === 1, "id", `is the id of more than one entry: ${same.join(" and ")}`);
    checkEntry(entry);

    return null;
  } catch (error) {
    if (!(error instanceof Fault)) throw error;

    return { id: nameEntry(entry, index), field: error.field, message: error.message };
  }
}

/** A field of the list itself, or its default where it is absent or wrong. */
function readListField(manifest, name, fallback, checkField, problems) {
  if (manifest[name] === undefined) return fallback;

  try {
    checkField(manifest[name]);

    return manifest[name];
  } catch (error) {
    if (!(error instanceof Fault)) throw error;
    problems.push({ id: "", field: error.field, message: error.message });

    return fallback;
  }
}

function checkWidths(widths) {
  checkArray(widths, "widths", (width, path) => {
    check(Number.isInteger(width) && width >= 240 && width <= 2560, path, "must be a whole number from 240 to 2560");
  });
  check(widths.length > 0, "widths", "must have at least one width");
}

/**
 * The entries of a parsed manifest.json that keep the contract, and one problem for each that does
 * not. Throws when there is no list of entries at all.
 *
 * @returns {{ title: string, widths: number[], entries: Entry[], problems: Problem[] }}
 */
export function readEntries(manifest) {
  if (!isObject(manifest) || !Array.isArray(manifest.entries)) throw new Error("The list has no array of entries.");

  const problems = Object.keys(manifest)
    .filter((name) => !LIST_FIELDS.includes(name))
    .map((name) => ({ id: "", field: name, message: "is not a field of the list" }));
  const title = readListField(manifest, "title", DEFAULT_TITLE, (value) => checkRequired(value, "title"), problems);
  const widths = readListField(manifest, "widths", DEFAULT_WIDTHS, checkWidths, problems);
  const entries = [];

  manifest.entries.forEach((entry, index) => {
    const problem = findProblem(entry, index, manifest.entries);

    if (problem) problems.push(problem);
    else entries.push(entry);
  });

  return { title, widths, entries, problems };
}

/** A problem as one line of text. A problem of the list has no entry to name. */
export const formatProblem = ({ id, field, message }) => [id, field, message].filter(Boolean).join(": ");

/** The state with this id, else the first one, which is the default. */
export const findState = (entry, id) => entry.states.find((state) => state.id === id) ?? entry.states[0];

// A choice comes from an address or a field, as text.
function readChoice(control, choice) {
  const text = String(choice);

  if (control.kind !== "boolean" || (text !== "true" && text !== "false")) return text;

  return text === "true";
}

/**
 * The value of each option: what the state sets, else what was chosen if it fits the option, else the
 * initial value.
 *
 * @param {Entry} entry
 * @returns {Record<string, string | boolean>}
 */
export function resolveValues(entry, state, chosen) {
  const set = findState(entry, state).values ?? {};

  return Object.fromEntries(
    Object.entries(entry.controls ?? {}).map(([name, control]) => {
      if (Object.hasOwn(set, name)) return [name, set[name]];

      const choice = Object.hasOwn(chosen, name) ? readChoice(control, chosen[name]) : undefined;

      return [name, fits(control, choice) ? choice : control.initial];
    }),
  );
}

/** Whether a choice made as text, as in an address, is one that the option takes. */
export const isChoice = (control, choice) => fits(control, readChoice(control, choice));

/** The chosen options of an address, which are its `c.<option>` parameters. */
export const readChoices = (query) =>
  Object.fromEntries(
    [...query].filter(([name]) => name.startsWith("c.")).map(([name, value]) => [name.slice(2), value]),
  );

/** The address of a file of the folder, relative to the site. */
export const makeFileAddress = (file) => file.split("/").map(encodeURIComponent).join("/");

/** The address of one view of an entry, relative to the site, so that it works under any path. */
export function makeFrameAddress(entry, { state, screen, theme, values }) {
  const query = new URLSearchParams({ entry: entry.id, state, theme });

  if (screen) query.set("screen", screen);
  for (const [name, value] of Object.entries(values)) query.set(`c.${name}`, value);

  // A picture is drawn by a page of the tool.
  const page = entry.image ? "kit/image.html" : makeFileAddress(entry.frame);

  return `${page}?${query}`;
}
