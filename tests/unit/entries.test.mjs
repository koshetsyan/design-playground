import assert from "node:assert/strict";
import { test } from "node:test";

import { makeFrameAddress, readEntries, resolveValues } from "../../kit/browser/entries.js";

const BUTTON = {
  id: "components/button",
  kind: "component",
  title: "Button",
  about: "Starts an action.",
  group: "Actions",
  source: "button.html",
  code: "<button>{label}</button>",
  frame: "button.html",
  states: [
    { id: "default", title: "One button" },
    { id: "off", title: "Off", about: "Cannot be pressed.", code: "<button disabled>", values: { disabled: true } },
    { id: "all", title: "Every size", every: ["size"] },
  ],
  controls: {
    label: { kind: "text", about: "The words on it.", initial: "Save" },
    size: { kind: "select", about: "How big.", options: ["small", "large"], initial: "small" },
    disabled: { kind: "boolean", about: "Cannot be pressed.", initial: false },
  },
  props: [{ name: "onClick", type: "() => void", about: "Runs on a press." }],
  usage: ["One for each form."],
  height: 0,
  thumbnail: { size: "large" },
};

const CARD = {
  id: "components/card",
  kind: "component",
  title: "Card",
  about: "Holds content.",
  frame: "cards/card.html",
  states: [{ id: "default", title: "One card" }],
};

const withControl = (name, control) => ({ controls: { ...BUTTON.controls, [name]: control } });
const withState = (state) => ({ states: [{ id: "default", title: "One button", ...state }] });

test("a list that keeps the contract is read as written", () => {
  const read = readEntries({ title: "Acme", widths: [240, 2560], entries: [BUTTON, CARD] });

  assert.deepEqual(read, { title: "Acme", widths: [240, 2560], entries: [BUTTON, CARD], problems: [] });
});

test("a list without a title and widths takes the defaults", () => {
  const { title, widths } = readEntries({ entries: [] });

  assert.equal(title, "Design system");
  assert.deepEqual(widths, [320, 390, 768, 1024, 1440]);
});

test("a prototype may name its screens, and an entry may be a picture", () => {
  const flow = { ...CARD, id: "prototypes/flow", kind: "prototype", screens: ["one", "two"] };
  const sketch = { ...CARD, id: "prototypes/sketch", kind: "prototype", frame: undefined, image: "sketch.png" };

  assert.deepEqual(readEntries({ entries: [flow, sketch] }).problems, []);
});

test("an option may be an object, whose value is what is named", () => {
  const options = ["small", { value: "large", color: "#b4232c", icon: "icons/large.svg" }];
  const size = { ...BUTTON.controls.size, options, initial: "large" };
  const entry = { ...BUTTON, ...withControl("size", size), thumbnail: { size: "large" } };

  assert.deepEqual(readEntries({ entries: [entry] }).problems, []);
  assert.equal(resolveValues(entry, "default", { size: "small" }).size, "small");
  assert.equal(resolveValues(entry, "default", {}).size, "large");
});

// Each row: what is wrong, the change to a right entry, and the field that the problem names.
const WRONG_FIELDS = [
  ["a field that is not one of an entry", { fragment: true }, "fragment"],
  ["no kind", { kind: undefined }, "kind"],
  ["a kind that is not one", { kind: "widget" }, "kind"],
  ["an empty title", { title: "" }, "title"],
  ["no about", { about: undefined }, "about"],
  ["a group that is not a string", { group: 1 }, "group"],
  ["a source that is not a string", { source: 1 }, "source"],
  ["code that is not a string", { code: [] }, "code"],
  ["no frame", { frame: undefined }, "frame"],
  ["a frame with a scheme", { frame: "https://example.com/a.html" }, "frame"],
  ["a frame from the root", { frame: "/button.html" }, "frame"],
  ["a frame above the folder", { frame: "pages/../../button.html" }, "frame"],
  ["a frame with a query", { frame: "button.html?size=1" }, "frame"],
  ["a frame with a fragment", { frame: "button.html#top" }, "frame"],
  ["a frame that is a folder", { frame: "pages/" }, "frame"],
  ["a frame among the tool's files", { frame: "./kit/button.html" }, "frame"],
  ["an image beside a frame", { image: "a.png" }, "image"],
  ["an image above the folder", { frame: undefined, image: "../a.png" }, "image"],
  ["screens outside a prototype", { screens: ["a"] }, "screens"],
  ["screens of a picture", { kind: "prototype", frame: undefined, image: "a.png", screens: ["a"] }, "screens"],
  ["an empty list of screens", { kind: "prototype", screens: [] }, "screens"],
  ["a screen name with a space", { kind: "prototype", screens: ["two words"] }, "screens[0]"],
  ["two screens with one name", { kind: "prototype", screens: ["a", "a"] }, "screens[1]"],
  ["no states", { states: undefined }, "states"],
  ["an empty list of states", { states: [] }, "states"],
  ["a state that is not an object", { states: ["default"] }, "states[0]"],
  ["a field that is not one of a state", withState({ screen: "a" }), "states[0].screen"],
  ["a state id with a space", withState({ id: "two words" }), "states[0].id"],
  ["two states with one id", { states: [BUTTON.states[0], BUTTON.states[0]] }, "states[1].id"],
  ["a state without a title", withState({ title: undefined }), "states[0].title"],
  ["a state's about that is not a string", withState({ about: 1 }), "states[0].about"],
  ["a state's code that is not a string", withState({ code: 1 }), "states[0].code"],
  ["a value of no control", withState({ values: { tone: "loud" } }), "states[0].values.tone"],
  ["a value that a select lacks", withState({ values: { size: "huge" } }), "states[0].values.size"],
  ["a boolean given as text", withState({ values: { disabled: "true" } }), "states[0].values.disabled"],
  ["a text given as a number", withState({ values: { label: 1 } }), "states[0].values.label"],
  ["every value of no control", withState({ every: ["size", "tone"] }), "states[0].every[1]"],
  ["controls that are a list", { controls: [], states: [CARD.states[0]], thumbnail: undefined }, "controls"],
  [
    "a control name with a dash",
    withControl("aria-label", { kind: "text", about: "A", initial: "" }),
    "controls.aria-label",
  ],
  ["a control kind that is not one", withControl("size", { kind: "number" }), "controls.size.kind"],
  [
    "a field that is not one of a control",
    withControl("label", { ...BUTTON.controls.label, options: ["a"] }),
    "controls.label.options",
  ],
  ["a control without an about", withControl("label", { kind: "text", initial: "" }), "controls.label.about"],
  ["a select without options", withControl("size", { kind: "select", about: "A" }), "controls.size.options"],
  ["a select with no option", withControl("size", { ...BUTTON.controls.size, options: [] }), "controls.size.options"],
  [
    "an empty option",
    withControl("size", { ...BUTTON.controls.size, options: ["small", ""] }),
    "controls.size.options[1]",
  ],
  [
    "an initial value that is no option",
    withControl("size", { ...BUTTON.controls.size, initial: "huge" }),
    "controls.size.initial",
  ],
  ["no initial value", withControl("disabled", { kind: "boolean", about: "A" }), "controls.disabled.initial"],
  [
    "an option that is neither a string nor an object",
    withControl("size", { ...BUTTON.controls.size, options: ["small", 2] }),
    "controls.size.options[1]",
  ],
  [
    "an option object without a value",
    withControl("size", { ...BUTTON.controls.size, options: ["small", { color: "red" }] }),
    "controls.size.options[1].value",
  ],
  [
    "a field that is not one of an option",
    withControl("size", { ...BUTTON.controls.size, options: [{ value: "small", label: "S" }] }),
    "controls.size.options[0].label",
  ],
  [
    "a color that is not a string",
    withControl("size", { ...BUTTON.controls.size, options: [{ value: "small", color: 1 }] }),
    "controls.size.options[0].color",
  ],
  [
    "an icon outside the folder",
    withControl("size", { ...BUTTON.controls.size, options: [{ value: "small", icon: "../a.svg" }] }),
    "controls.size.options[0].icon",
  ],
  ["props that are not a list", { props: {} }, "props"],
  ["a prop without a type", { props: [{ name: "a", about: "A" }] }, "props[0].type"],
  [
    "a field that is not one of a prop",
    { props: [{ name: "a", type: "b", about: "c", initial: 1 }] },
    "props[0].initial",
  ],
  ["usage that is not lines of text", { usage: [1] }, "usage[0]"],
  ["a height below 0", { height: -1 }, "height"],
  ["a height that is not a number", { height: "100" }, "height"],
  ["a thumbnail value that does not fit", { thumbnail: { size: "huge" } }, "thumbnail.size"],
];

for (const [wrong, change, field] of WRONG_FIELDS) {
  test(`${wrong} leaves the entry out, names the field and keeps the others`, () => {
    const { entries, problems } = readEntries({ entries: [{ ...BUTTON, ...change }, CARD] });

    assert.deepEqual(entries, [CARD]);
    assert.deepEqual(
      problems.map((problem) => [problem.id, problem.field]),
      [["components/button", field]],
    );
    assert.notEqual(problems[0].message, "");
  });
}

test("an entry with two wrong fields gives one problem", () => {
  const { problems } = readEntries({ entries: [{ ...BUTTON, title: "", about: "" }] });

  assert.deepEqual(problems, [{ id: "components/button", field: "title", message: "must be a non-empty string" }]);
});

test("an entry without a usable id is named by its place in the list", () => {
  const { entries, problems } = readEntries({ entries: [CARD, { ...BUTTON, id: undefined }, "button"] });

  assert.deepEqual(entries, [CARD]);
  assert.deepEqual(
    problems.map((problem) => [problem.id, problem.field]),
    [
      ["entries[1]", "id"],
      ["entries[2]", ""],
    ],
  );
});

test("an id with a capital letter is refused", () => {
  const { problems } = readEntries({ entries: [{ ...CARD, id: "components/Card" }] });

  assert.deepEqual(
    problems.map((problem) => [problem.id, problem.field]),
    [["components/Card", "id"]],
  );
});

test("two entries with one id are both left out, and both are named", () => {
  const { entries, problems } = readEntries({ entries: [BUTTON, CARD, { ...CARD, id: BUTTON.id }] });
  const message = "is the id of more than one entry: “Button” and “Card”";

  assert.deepEqual(entries, [CARD]);
  assert.deepEqual(problems, [
    { id: BUTTON.id, field: "id", message },
    { id: BUTTON.id, field: "id", message },
  ]);
});

test("one of two entries with one id that has no title is named by its place", () => {
  const { problems } = readEntries({ entries: [CARD, { ...CARD, title: undefined }] });

  assert.equal(problems[0].message, "is the id of more than one entry: “Card” and entries[1]");
});

test("a wrong field of the list itself leaves out no entry", () => {
  const read = readEntries({ title: "", widths: [320, 100], themes: ["light"], entries: [CARD] });

  assert.deepEqual(read.entries, [CARD]);
  assert.equal(read.title, "Design system");
  assert.deepEqual(read.widths, [320, 390, 768, 1024, 1440]);
  assert.deepEqual(
    read.problems.map((problem) => [problem.id, problem.field]),
    [
      ["", "themes"],
      ["", "title"],
      ["", "widths[1]"],
    ],
  );
});

test("widths are whole numbers, at least one", () => {
  for (const widths of [[], [390.5], [2561], "390"]) {
    assert.equal(readEntries({ widths, entries: [] }).problems.length, 1, JSON.stringify(widths));
  }
});

test("a list without an array of entries is refused", () => {
  for (const manifest of [null, [], "entries", {}, { entries: {} }]) {
    assert.throws(() => readEntries(manifest), /no array of entries/, JSON.stringify(manifest));
  }
});

test("what a state sets wins over what was chosen", () => {
  assert.equal(resolveValues(BUTTON, "off", { disabled: "false" }).disabled, true);
});

test("what was chosen wins over the initial value", () => {
  assert.deepEqual(resolveValues(BUTTON, "default", { label: "", size: "large", disabled: "true" }), {
    label: "",
    size: "large",
    disabled: true,
  });
});

test("a choice that does not fit its option gives the initial value", () => {
  assert.deepEqual(resolveValues(BUTTON, "default", { size: "huge", disabled: "yes", tone: "loud" }), {
    label: "Save",
    size: "small",
    disabled: false,
  });
});

test("a state that the entry lacks is the default state", () => {
  assert.equal(resolveValues(BUTTON, "gone", {}).disabled, false);
});

test("a control named like a property of every object takes its own value", () => {
  const entry = { ...CARD, controls: { constructor: { kind: "text", about: "A", initial: "own" } } };

  assert.deepEqual(resolveValues(entry, "default", {}), { constructor: "own" });
});

test("the address of a frame is relative and carries the view", () => {
  const address = makeFrameAddress(BUTTON, {
    state: "off",
    theme: "dark",
    values: { label: "a & b" },
  });

  assert.equal(address, "button.html?entry=components%2Fbutton&state=off&theme=dark&c.label=a+%26+b");
});

test("the address of a picture is a page of the tool, and a screen is named when given", () => {
  const view = { state: "a", screen: "two", theme: "light", values: {} };
  const address = makeFrameAddress({ ...CARD, frame: undefined, image: "sketch.png" }, view);

  assert.equal(address, "kit/image.html?entry=components%2Fcard&state=a&theme=light&screen=two");
});

test("a file name that holds a sign of an address stays a file name", () => {
  const address = makeFrameAddress({ ...CARD, frame: "my pages/50%.html" }, { state: "a", theme: "light", values: {} });

  assert.equal(address.split("?")[0], "my%20pages/50%25.html");
});
