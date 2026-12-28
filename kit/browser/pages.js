// The overview, a component's or a foundation's page, and a view. Each draws from the manifest and
// returns the previews it made.

import { findState, resolveValues } from "./entries.js";
import { Preview } from "./preview.js";

export function makeElement(tag, properties = {}, ...children) {
  const node = document.createElement(tag);

  for (const [name, value] of Object.entries(properties)) {
    if (value === undefined || value === null) continue;
    if (name in node && name !== "list") node[name] = value;
    else node.setAttribute(name, value);
  }

  node.append(...children.filter(Boolean));

  return node;
}

// What was last folded or unfolded, so that it stays that way on every page.
const folds = new Map(JSON.parse(localStorage.getItem("preview-folds") ?? "[]"));

/** A part under a heading that folds it away. `isForced` opens it, whatever was chosen before. */
export function makeFold({ key, title, className, isForced = false, isOpenByDefault = true }, ...children) {
  const summary = makeElement("summary", { textContent: title });
  const fold = makeElement("details", { className }, summary, ...children);

  fold.open = isForced || (folds.get(key) ?? isOpenByDefault);
  // A click runs before the element toggles, and only a click is a choice.
  summary.addEventListener("click", () => {
    folds.set(key, !fold.open);
    localStorage.setItem("preview-folds", JSON.stringify([...folds]));
  });

  return fold;
}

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

  copy.onclick = async () => {
    await navigator.clipboard.writeText(body.textContent);
    copy.textContent = "Copied";
    setTimeout(() => (copy.textContent = "Copy"), 1500);
  };

  return {
    element: makeElement("div", { className: "code" }, makeElement("pre", {}, body), copy),
    show: (code) => (body.textContent = code),
  };
}

/** Text with its `code` spans marked up. */
const prose = (text) =>
  text.split("`").map((part, index) => (index % 2 ? makeElement("code", { textContent: part }) : part));

function makeHeading(entry) {
  return [
    makeElement("h1", { textContent: entry.title }),
    makeElement("p", { textContent: entry.about }),
    makeElement("p", { className: "muted" }, makeElement("code", { textContent: entry.source })),
  ];
}

/** One button for each state. */
function makeStates(entry, context, onChange) {
  const about = makeElement("p");
  const buttons = entry.states.map((state) => {
    const button = makeElement("button", { type: "button", textContent: state.title });

    button.onclick = () => {
      context.state = state.id;
      show();
      onChange();
    };

    return [state, button];
  });
  const show = () => {
    const current = findState(entry, context.state);

    for (const [state, button] of buttons) button.setAttribute("aria-pressed", String(state === current));
    about.textContent = current.about ?? "";
    about.hidden = !current.about;
  };

  show();

  return makeElement(
    "div",
    { className: "states", role: "group", "aria-label": "State" },
    makeElement("span", { textContent: "State" }),
    ...buttons.map(([, button]) => button),
    about,
  );
}

/** Each option with what it does. One the state decides is shown, and cannot be changed. */
function makeOptions(entry, context, onChange) {
  const fields = Object.entries(entry.controls ?? {}).map(([name, control]) => {
    const id = `option-${name}`;
    const about = makeElement("small", { id: `${id}-about` });
    let input;

    if (control.kind === "select") {
      input = makeElement(
        "select",
        { id },
        ...control.options.map((option) => makeElement("option", { textContent: option })),
      );
    } else {
      input = makeElement("input", { id, type: control.kind === "boolean" ? "checkbox" : "text" });
    }

    input.setAttribute("aria-describedby", about.id);
    input.name = name;
    input.addEventListener(control.kind === "text" ? "input" : "change", () => {
      context.values[name] = String(control.kind === "boolean" ? input.checked : input.value);
      onChange();
    });

    const label = makeElement("label", { htmlFor: id }, makeElement("code", { textContent: name }));

    return { name, control, input, about, element: makeElement("div", { className: "option" }, label, input, about) };
  });
  const show = () => {
    const state = findState(entry, context.state);
    const values = resolveValues(entry, state.id, context.values);

    for (const { name, control, input, about } of fields) {
      const isSet = state.values?.[name] !== undefined;
      const isAll = state.every?.includes(name) ?? false;

      if (control.kind === "boolean") input.checked = values[name];
      else if (input.value !== values[name]) input.value = values[name];
      input.disabled = isSet || isAll;
      about.className = isSet || isAll ? "forced" : "";
      const locked = isSet ? `Set by the state “${state.title}”.` : "Every value is shown.";

      about.replaceChildren(...prose(isSet || isAll ? locked : control.about));
    }
  };

  show();

  const element =
    fields.length > 0 ? makeElement("div", { className: "options" }, ...fields.map((field) => field.element)) : null;

  return { element, show };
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

/** A component's thumbnail: the prototype as a narrow screen draws it, a little smaller. */
function makeThumbnail(entry, context) {
  const preview = new Preview({ title: entry.title, height: "fill", thumbnail: !entry.thumbnail });
  const values = entry.thumbnail ?? {};
  const load = () => preview.load(context.address(entry, entry.states[0].id, values));

  preview.setWidth(300);
  preview.fixedWidth = true;
  preview.element.style.height = "140px";
  preview.element.inert = true;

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
    makeElement("h2", { textContent: group }),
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
  const intro = `${components.length} components. Open one to try it, pick a state, change its options and copy its code.`;
  const page = makeElement(
    "div",
    { className: "doc" },
    makeElement("h1", { textContent: "All components" }),
    makeElement("p", { textContent: intro }),
    ...sections,
  );

  return { page, previews };
}

/** A component or a foundation: its states, its options, one live prototype and the code for it. */
function renderComponent(entry, context) {
  const preview = new Preview({ title: entry.title, width: context.width, minHeight: entry.height });
  const block = entry.code ? makeCodeBlock() : null;
  const load = () => preview.load(context.address(entry, findState(entry, context.state).id));
  // A state may bring its own snippet, filled from the options like the entry's.
  const showCode = () => {
    const state = findState(entry, context.state);

    block?.show(fillCode(state.code ?? entry.code, resolveValues(entry, state.id, context.values)));
  };
  const options = makeOptions(entry, context, () => {
    preview.refresh();
    options.show();
    showCode();
    context.save();
  });
  // A state is a new start of the prototype, so it loads. A single state needs no buttons.
  const states =
    entry.states.length < 2
      ? null
      : makeStates(entry, context, () => {
          options.show();
          showCode();
          context.save();
          void load();
        });

  preview.refresh = () => {
    if (!preview.update(context.theme, context.values)) void load();
  };

  context.first.push(load());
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
  const preview = new Preview({ title: entry.title, width: context.width, height: "fill" });
  const alone = makeElement("a", { textContent: "Open alone", target: "_blank", rel: "noreferrer" });
  const load = () => {
    alone.href = context.address(entry, findState(entry, context.state).id);

    return preview.load(alone.href);
  };
  const states = makeStates(entry, context, () => {
    context.save();
    void load();
  });

  preview.refresh = () => {
    alone.href = context.address(entry, findState(entry, context.state).id);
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
