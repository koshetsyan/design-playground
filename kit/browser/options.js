// The options of a component as fields: each with its name, its control and what it does, in sight.
// An option that the shown state decides keeps its place, takes the focus and says why, and does not
// change.

import { makeDropdown } from "./dropdown.js";
import { announce, makeElement, prose } from "./elements.js";
import { makeFileAddress, resolveValues, toOption } from "./entries.js";

// More values than this are a list behind a button.
const MOST_JOINED = 4;
// Joined values with more letters than this need the room of two columns.
const LONG_VALUES = 18;

/** Stops a press on a held control, and says why it did nothing. */
function refuse(event, name, held) {
  const reason = held();

  if (!reason) return;
  event.preventDefault();
  announce(`${name}: ${reason}`);
}

const markHeld = (input, held) => input.setAttribute("aria-disabled", String(held() !== null));

function makeSwitch({ name, describedBy, held, onPick }) {
  const input = makeElement("input", {
    type: "checkbox",
    role: "switch",
    "aria-label": name,
    "aria-describedby": describedBy,
  });
  const track = makeElement("span", { className: "track", "aria-hidden": "true" });
  const word = makeElement("span", { "aria-hidden": "true" });

  input.onclick = (event) => refuse(event, name, held);
  input.onchange = () => onPick(String(input.checked));

  return {
    element: makeElement("label", { className: "switch" }, input, track, word),
    show(value) {
      input.checked = value;
      word.textContent = value ? "On" : "Off";
      markHeld(input, held);
    },
  };
}

// A held field is read-only and not disabled, so it still takes the focus and its text can be read.
function makeTextField({ name, describedBy, held, onPick }) {
  const input = makeElement("input", {
    type: "text",
    autocomplete: "off",
    "aria-label": name,
    "aria-describedby": describedBy,
  });

  input.oninput = () => onPick(input.value);
  input.onclick = (event) => refuse(event, name, held);
  input.onkeydown = (event) => {
    const isShortcut = event.ctrlKey || event.metaKey;
    const wouldType = !isShortcut && (event.key.length === 1 || ["Backspace", "Delete"].includes(event.key));

    if (wouldType) refuse(event, name, held);
  };

  return {
    element: input,
    show(value) {
      if (input.value !== value) input.value = value;
      input.readOnly = held() !== null;
    },
  };
}

// Radio buttons, so that the arrows and the count of the group come from the browser.
function makeJoined({ name, items, describedBy, held, onPick }) {
  const inputs = items.map((item) => {
    const input = makeElement("input", {
      type: "radio",
      name: `option-${name}`,
      value: item.value,
      "aria-describedby": describedBy,
    });

    input.onclick = (event) => refuse(event, name, held);
    input.onkeydown = (event) => {
      if (event.key.startsWith("Arrow")) refuse(event, name, held);
    };
    input.onchange = () => onPick(item.value);

    return input;
  });
  const labels = inputs.map((input) =>
    makeElement("label", {}, input, makeElement("span", { textContent: input.value, "data-text": input.value })),
  );

  return {
    element: makeElement("div", { className: "joined", role: "radiogroup", "aria-label": name }, ...labels),
    show(value) {
      for (const input of inputs) {
        input.checked = input.value === value;
        markHeld(input, held);
      }
    },
  };
}

function makeList({ name, items, describedBy, held, onPick }) {
  const dropdown = makeDropdown({ label: name, items, selected: "", onPick, describedBy, held });

  return {
    element: dropdown.element,
    show: (value, isEvery) => dropdown.select(value, isEvery ? "all" : undefined),
  };
}

const listItems = (control) =>
  control.options.map(toOption).map(({ value, color, icon }) => ({
    value,
    label: value,
    color,
    icon: icon && makeFileAddress(icon),
  }));

function makeControl(control, settings) {
  if (control.kind === "boolean") return makeSwitch(settings);
  if (control.kind === "text") return makeTextField(settings);

  const items = listItems(control);

  return (items.length > MOST_JOINED ? makeList : makeJoined)({ ...settings, items });
}

const isLong = (control) =>
  control.kind === "select" &&
  control.options.length <= MOST_JOINED &&
  listItems(control)
    .map((item) => item.value)
    .join("").length > LONG_VALUES;

/**
 * `chosen` holds what the reader picked, and `onChange` is told of each pick, as text. `hold` shows
 * the values of a state and marks the options that it decides. The first call of it fills the fields.
 *
 * @param {import("./entries.js").Entry} entry
 * @returns {{ element: HTMLElement | null, hold: (state: import("./entries.js").State) => void }}
 */
export function makeOptions(entry, chosen, onChange) {
  let state;
  const fields = Object.entries(entry.controls ?? {}).map(([name, control]) => {
    const isEvery = () => state?.every?.includes(name) ?? false;
    const held = () => {
      if (Object.hasOwn(state?.values ?? {}, name)) return `Set by the state “${state.title}”.`;

      return isEvery() ? `The state “${state.title}” shows every value.` : null;
    };
    const about = makeElement("p", { id: `option-${name}-about`, className: "about" }, ...prose(control.about));
    const tag = makeElement("span", { className: "held-tag" });
    const onPick = (value) => onChange(name, value);
    const field = makeControl(control, { name, describedBy: about.id, held, onPick });
    const head = makeElement("div", { className: "option-head" }, makeElement("code", { textContent: name }), tag);
    const element = makeElement("div", { className: "option" }, head, field.element, about);

    element.classList.toggle("wide", isLong(control));

    const show = (value) => {
      element.classList.toggle("held", held() !== null);
      tag.textContent = isEvery() ? "All shown" : "Set by state";
      field.show(value, isEvery());
    };

    return { name, element, show };
  });
  const hold = (next) => {
    state = next;

    const values = resolveValues(entry, state.id, chosen);

    for (const field of fields) field.show(values[field.name]);
  };
  const grid = () => makeElement("div", { className: "options" }, ...fields.map((field) => field.element));

  return { element: fields.length > 0 ? grid() : null, hold };
}
