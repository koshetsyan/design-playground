// The overview, a component's or a foundation's page, and a view. Each draws from the manifest and
// returns the previews it made.

import { announce, makeElement, makeFold, prose } from "./elements.js";
import { findState, resolveValues } from "./entries.js";
import { highlight } from "./highlight/index.js";
import { makeOptions } from "./options.js";
import { Preview } from "./preview.js";

/**
 * `{name}` becomes an option's value. `{?name:text}` stays while the boolean option is on, and
 * `{?name=value:text}` while the option has that value.
 */
// A condition's text may hold braces of its own, two deep, such as `{ loop: true }`.
const CONDITION = /\{\?(\w+)(?:=([\w-]+))?:((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}/g;

function fillCode(template, values) {
  return template
    .replace(CONDITION, (_match, name, wanted, text) => (String(values[name]) === (wanted ?? "true") ? text : ""))
    .replace(/\{(\w+)\}/g, (match, name) => (Object.hasOwn(values, name) ? values[name] : match));
}

function makeCodeBlock() {
  const body = makeElement("code");
  const copy = makeElement("button", { type: "button", textContent: "Copy" });
  let code = "";
  let reset;
  const say = (label, line) => {
    copy.textContent = label;
    announce(line);
    clearTimeout(reset);
    reset = setTimeout(() => (copy.textContent = "Copy"), 1500);
  };

  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(code);
      say("Copied", "Code copied.");
    } catch {
      // Where the browser gives no clipboard, as over plain HTTP to another computer.
      getSelection().selectAllChildren(body);
      say("Selected", "Code selected. Copy it with the keyboard.");
    }
  };

  // A long line scrolls, so the keyboard has to reach it.
  const lines = makeElement("pre", { tabindex: "0", role: "group", "aria-label": "Code" }, body);

  return {
    element: makeElement("div", { className: "code" }, lines, copy),
    show: (next) => {
      code = next;
      // The colorer escapes the code, so this is the one markup that the workbench assigns.
      body.innerHTML = highlight(code);
    },
  };
}

function makeHeading(entry) {
  return [
    makeElement("h1", { textContent: entry.title }),
    makeElement("p", { textContent: entry.about }),
    makeElement("p", { className: "muted" }, makeElement("code", { textContent: entry.source })),
  ];
}

const listNames = (names) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

const holdsNothing = (state) => Object.keys(state.values ?? {}).length === 0 && !state.every?.length;

/** What a state does to the options, in words. */
function describeHeld(entry, state) {
  const set = Object.keys(state.values ?? {});
  const every = state.every ?? [];
  const free = entry.states.find(holdsNothing);
  const lines = [];

  if (set.length > 0) {
    lines.push(`This state sets ${listNames(set)}.`);
    if (free) lines.push(`Pick “${free.title}” to change ${set.length > 1 ? "them" : "it"}.`);
  }

  if (every.length > 0) lines.push(`This state shows every value of ${listNames(every)}.`);
  // Where another state holds something, its line keeps the room, which would else look empty here.
  if (lines.length === 0 && entry.controls && !entry.states.every(holdsNothing)) {
    lines.push("Every option is yours to change.");
  }

  return lines.join(" ");
}

/** One button for each state, and under them a line about the chosen one. */
function makeStates(entry, context, onChange) {
  const buttons = entry.states.map((state) => {
    const button = makeElement("button", { type: "button", textContent: state.title, "data-text": state.title });

    button.onclick = () => {
      context.state = state.id;
      show();
      onChange();
    };

    return [state, button];
  });
  const lines = entry.states.map((state) => {
    const text = [state.about, describeHeld(entry, state)].filter(Boolean).join(" ");

    return [state, makeElement("p", { textContent: text })];
  });
  const hasLines = lines.some(([, line]) => line.textContent);
  const show = () => {
    const current = findState(entry, context.state);

    for (const [state, button] of buttons) button.setAttribute("aria-pressed", String(state === current));
    for (const [state, line] of lines) line.classList.toggle("shown", state === current);
  };

  show();

  return makeElement(
    "div",
    { className: "states", role: "group", "aria-label": "State" },
    makeElement("span", { textContent: "State" }),
    ...buttons.map(([, button]) => button),
    // All the lines lie in one place, so the longest keeps its height and nothing below moves.
    hasLines && makeElement("div", { className: "state-lines" }, ...lines.map(([, line]) => line)),
  );
}

function makeTable(heads, rows) {
  return makeElement(
    "div",
    { className: "table-scroll" },
    makeElement(
      "table",
      {},
      makeElement("tr", {}, ...heads.map((head) => makeElement("th", { textContent: head }))),
      ...rows.map((cells) => makeElement("tr", {}, ...cells)),
    ),
  );
}

/** A live frame that says so in its own place when it fails, and offers a new try. */
function makeStage(settings, context, makeAddress) {
  const failure = makeElement("div", { role: "status" });
  const load = () => {
    failure.replaceChildren();

    return preview.load(makeAddress());
  };
  const retry = () => {
    context.focusPage();
    void load();
  };
  const preview = new Preview({
    ...settings,
    onFailure: (reason) => failure.replaceChildren(makeFailure(reason, makeAddress(), retry)),
  });

  preview.stage.append(failure);

  return { preview, load };
}

function makeFailure(reason, address, onRetry) {
  const retry = makeElement("button", { type: "button", textContent: "Try again" });
  const alone = makeElement("a", {
    className: "button",
    href: address,
    target: "_blank",
    rel: "noreferrer",
    textContent: "Open alone",
  });

  retry.onclick = onRetry;

  return makeElement(
    "div",
    { className: "failure" },
    makeElement("p", {}, makeElement("strong", { textContent: "This entry did not load." })),
    makeElement("p", { textContent: reason }),
    makeElement("div", {}, retry, alone),
  );
}

/** A component's thumbnail: the prototype as a narrow screen draws it, a little smaller. */
function makeThumbnail(entry, context) {
  const failed = makeElement("span", { className: "failed", textContent: "Did not load" });
  const preview = new Preview({
    title: entry.title,
    height: "fill",
    thumbnail: !entry.thumbnail,
    onFailure: () => preview.stage.append(failed),
  });
  const values = entry.thumbnail ?? {};
  const load = () => {
    failed.remove();

    return preview.load(context.address(entry, entry.states[0].id, values));
  };

  preview.setWidth(300);
  preview.fixedWidth = true;
  preview.element.style.height = "140px";
  preview.viewport.inert = true;

  preview.refresh = () => {
    if (preview.started && !preview.update(context.theme, values)) void load();
  };

  context.whenNear(preview.element, () => {
    preview.started = true;
    void load();
  });

  return preview;
}

function renderOverview(context) {
  const components = context.manifest.entries.filter((entry) => entry.kind === "component");
  const groups = [...new Set(components.map((entry) => entry.group))];
  const previews = [];
  const sections = groups.flatMap((group) => [
    group && makeElement("h2", { textContent: group }),
    makeElement(
      "div",
      { className: "grid" },
      ...components
        .filter((entry) => entry.group === group)
        .map((entry) => {
          const preview = makeThumbnail(entry, context);
          const text = makeElement(
            "div",
            {},
            makeElement("strong", { textContent: entry.title }),
            makeElement("span", { textContent: entry.about }),
          );

          previews.push(preview);

          return context.makeLink(entry.id, { className: "card tile" }, preview.element, text);
        }),
    ),
  ]);
  const count = components.length === 1 ? "1 component" : `${components.length} components`;
  const intro =
    components.length === 0
      ? "No components yet. `docs/entries.md` says how to add one."
      : `${count}. Open one to try it, pick a state, change its options and copy its code.`;
  const page = makeElement(
    "div",
    { className: "doc" },
    makeElement("h1", { textContent: "All components" }),
    makeElement("p", {}, ...prose(intro)),
    ...sections.filter(Boolean),
  );

  return { page, previews };
}

/** A component or a foundation: its states, its options, one live prototype and the code for it. */
function renderComponent(entry, context) {
  const { preview, load } = makeStage(
    { title: entry.title, width: context.width, minHeight: entry.height },
    context,
    () => context.address(entry, findState(entry, context.state).id),
  );
  const block = entry.code ? makeCodeBlock() : null;
  const current = () => findState(entry, context.state);
  // A state may bring its own snippet, filled from the options like the entry's.
  const showCode = () => {
    const state = current();

    block?.show(fillCode(state.code ?? entry.code, resolveValues(entry, state.id, context.values)));
  };
  const options = makeOptions(entry, context.values, (name, value) => {
    context.values[name] = value;
    preview.refresh();
    options.hold(current());
    showCode();
    context.save();
  });
  // A state is a new start of the prototype, so it loads. A single state needs no buttons.
  const states =
    entry.states.length < 2
      ? null
      : makeStates(entry, context, () => {
          options.hold(current());
          showCode();
          context.save();
          void load();
        });

  preview.refresh = () => {
    if (!preview.update(context.theme, context.values)) void load();
  };

  context.first.push(load());
  options.hold(current());
  showCode();

  const card = makeElement(
    "div",
    { className: "card playground" },
    ...[
      states,
      options.element &&
        makeFold({ key: "panel:options", title: "Options", className: "panel options-panel" }, options.element),
      preview.element,
      block && makeFold({ key: "panel:code", title: "Code", className: "panel code-panel" }, block.element),
    ].filter(Boolean),
  );
  const parts = [...makeHeading(entry), card];

  if (entry.props) {
    parts.push(
      makeElement("h2", { textContent: entry.controls ? "Other props" : "Props" }),
      makeTable(
        ["Name", "Type", "What it does"],
        entry.props.map((prop) => [
          makeElement("td", {}, makeElement("code", { textContent: prop.name })),
          makeElement("td", {}, makeElement("code", { textContent: prop.type })),
          makeElement("td", {}, ...prose(prop.about)),
        ]),
      ),
    );
  }

  if (entry.usage) {
    parts.push(
      makeElement("h2", { textContent: "Usage" }),
      makeElement("ul", {}, ...entry.usage.map((line) => makeElement("li", {}, ...prose(line)))),
    );
  }

  return { page: makeElement("div", { className: "doc" }, ...parts), previews: [preview] };
}

/** A page or a prototype: its states, and the whole height for it. */
function renderView(entry, context) {
  const alone = makeElement("a", { textContent: "Open alone", target: "_blank", rel: "noreferrer" });
  // The bar's "Open alone" follows what the frame shows.
  const makeAddress = () => {
    const address = context.address(entry, findState(entry, context.state).id);

    alone.href = address;

    return address;
  };
  const { preview, load } = makeStage(
    { title: entry.title, width: context.width, height: "fill" },
    context,
    makeAddress,
  );
  const states = makeStates(entry, context, () => {
    context.save();
    void load();
  });

  preview.refresh = () => {
    makeAddress();
    if (!preview.update(context.theme, context.values)) void load();
  };

  states.append(alone);
  context.first.push(load());

  const page = makeElement(
    "div",
    { className: "view" },
    makeElement("div", { className: "view-bar" }, states),
    preview.element,
  );

  return { page, previews: [preview] };
}

export function renderPage(entry, context) {
  if (!entry) return renderOverview(context);
  if (entry.kind === "page" || entry.kind === "prototype") return renderView(entry, context);

  return renderComponent(entry, context);
}
