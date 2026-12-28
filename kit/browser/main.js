// The shell: the header's size and theme, the menu and the address. The pages are in pages.js.

import { makeDropdown } from "./dropdown.js";
import { makeElement, makeFold, prose } from "./elements.js";
import { isChoice, makeFrameAddress, readChoices, readEntries } from "./entries.js";
import { renderPage } from "./pages.js";

const FILL = "fill";
const CUSTOM = "custom";
const BOOT_LIMIT_MS = 15_000;

const byId = (id) => document.getElementById(id);
const nameSize = (width) => (width < 500 ? "Phone" : width < 900 ? "Tablet" : width < 1200 ? "Laptop" : "Desktop");
const isWidth = (width) => width === FILL || (/^\d+$/.test(width) && width >= 240 && width <= 2560);

async function readList() {
  const response = await fetch("manifest.json");

  if (!response.ok) throw new Error(`The server answered ${response.status}.`);

  return readEntries(await response.json());
}

/** The loading surface stays, says why, and offers a new try. Nothing behind it can be used. */
function showListFailure(reason) {
  document.querySelector("#boot .spinner").remove();
  byId("boot-text").textContent = "The list of entries did not load";
  Object.assign(byId("boot-reason"), { textContent: reason, hidden: false });
  Object.assign(byId("boot-retry"), { hidden: false, onclick: () => location.reload() });
  for (const part of document.querySelectorAll("header, nav, main")) part.hidden = true;
}

const manifest = await readList().catch((error) => {
  showListFailure(error.message);
  throw error;
});

const view = { id: "", state: "", width: FILL, values: {}, theme: document.documentElement.dataset.theme };
let sizes = null;
let previews = [];
let watcher = null;

const findEntry = (id) => manifest.entries.find((entry) => entry.id === id);

// The address wins. What it does not say is what was chosen last.
function readAddress() {
  const query = new URLSearchParams(location.search);
  const theme = query.get("theme");
  const width = query.get("width") ?? localStorage.getItem("preview-width") ?? FILL;

  view.id = query.get("entry") ?? "";
  view.state = query.get("state") ?? "";
  view.width = isWidth(width) ? width : FILL;
  view.values = readChoices(query);
  // The script of index.html has chosen a theme already, for an address that names none.
  if (theme === "light" || theme === "dark") view.theme = theme;
  document.documentElement.dataset.theme = view.theme;
  byId("theme").checked = view.theme === "dark";
}

/** Drops from the view what the address names and the list lacks, and gives a line about each. */
function checkAddress() {
  const entry = findEntry(view.id);

  if (!entry) {
    const lost = view.id;

    Object.assign(view, { id: "", state: "", values: {} });

    return lost ? [`No entry has the id “${lost}”. This is the overview.`] : [];
  }

  const notices = [];

  if (view.state && !entry.states.some((state) => state.id === view.state)) {
    // A page and a prototype call their states scenarios.
    const word = entry.kind === "page" || entry.kind === "prototype" ? "scenario" : "state";

    notices.push(`${entry.title} has no ${word} “${view.state}”. This is “${entry.states[0].title}”.`);
    view.state = "";
  }

  for (const [name, value] of Object.entries(view.values)) {
    const control = Object.hasOwn(entry.controls ?? {}, name) ? entry.controls[name] : null;

    if (control && isChoice(control, value)) continue;
    notices.push(
      control
        ? `${name} has no value “${value}”. It is “${control.initial}”.`
        : `${entry.title} has no option “${name}”.`,
    );
    delete view.values[name];
  }

  return notices;
}

function showNotices(notices) {
  const close = makeElement("button", { type: "button", textContent: "✕", "aria-label": "Close" });

  close.onclick = () => {
    byId("notices").replaceChildren();
    byId("main").focus();
  };

  const lines = makeElement("div", {}, ...notices.map((line) => makeElement("p", { textContent: line })));
  const box = makeElement("div", { className: "notice" }, lines, close);

  byId("notices").replaceChildren(...(notices.length > 0 ? [box] : []));
}

/** Says once, above every page, which entries are left out and why. */
function showProblems(problems) {
  if (problems.length === 0) return;

  // A problem of the list itself has no id, and leaves out no entry.
  const left = problems.filter((problem) => problem.id).length;
  const title =
    left === 0 ? "The list of entries has a mistake." : `${left} ${left === 1 ? "entry is" : "entries are"} left out.`;
  const rows = problems.map(({ id, field, message }) => {
    const names = [id, field].filter(Boolean).map((name) => makeElement("code", { textContent: name }));

    return makeElement("li", {}, ...names.flatMap((name) => [name, ": "]), ...prose(message));
  });
  // It scrolls by itself when long, so the keyboard has to reach it.
  const list = makeElement("ul", { tabindex: "0", "aria-label": "Mistakes in the list" }, ...rows);
  const summary = makeElement("summary", { textContent: title });

  byId("problems").replaceChildren(makeElement("details", { open: true }, summary, list));
}

function makeQuery(id) {
  const query = new URLSearchParams();

  if (id) query.set("entry", id);

  if (id && id === view.id) {
    if (view.state) query.set("state", view.state);
    for (const [name, value] of Object.entries(view.values)) query.set(`c.${name}`, value);
  }

  // Both are always written, so that an address reopens as it looks now.
  query.set("width", view.width);
  query.set("theme", view.theme);

  return `./?${query}`;
}

function save() {
  history.replaceState(null, "", makeQuery(view.id));
  // A new tab takes a link's address as it is written, so each one is written again.
  for (const link of document.querySelectorAll("a[data-entry]")) {
    link.setAttribute("href", makeQuery(link.dataset.entry));
  }
}

/** Shows what the address names, and corrects an address that names what is not there. */
function show() {
  readAddress();

  const notices = checkAddress();

  save();
  showNotices(notices);

  return draw();
}

// The focus goes to the new page, since what was pressed is often gone.
function showOtherPage() {
  void show();
  byId("main").focus();
}

function navigate(id) {
  history.pushState(null, "", makeQuery(id));
  showOtherPage();
}

function makeLink(id, properties, ...children) {
  const link = makeElement("a", { ...properties, href: makeQuery(id), "data-entry": id }, ...children);

  link.addEventListener("click", (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    navigate(id);
  });

  return link;
}

function showSize() {
  const input = byId("custom-width");
  const isListed = view.width === FILL || manifest.widths.includes(Number(view.width));

  sizes.select(isListed ? view.width : CUSTOM);
  input.hidden = isListed;
  if (!isListed && document.activeElement !== input) input.value = view.width;
}

function setWidth(width) {
  view.width = width;
  localStorage.setItem("preview-width", width);
  for (const preview of previews) if (!preview.fixedWidth) preview.setWidth(width);
  save();
}

/** The size picker: the listed widths, or one typed in. It holds for every page. */
function setUpSize() {
  const input = byId("custom-width");
  const listed = manifest.widths.map((width) => ({ value: String(width), label: `${nameSize(width)} · ${width}` }));

  sizes = makeDropdown({
    label: "Size",
    items: [{ value: FILL, label: "Fill the space" }, ...listed, { value: CUSTOM, label: "Custom…" }],
    selected: FILL,
    onPick: (size) => {
      sizes.select(size);
      input.hidden = size !== CUSTOM;
      if (size !== CUSTOM) return setWidth(size);
      input.value = view.width === FILL ? "390" : view.width;
      input.focus();
      setWidth(input.value);
    },
  });
  input.before(sizes.element);

  input.oninput = () => {
    if (isWidth(input.value)) setWidth(input.value);
  };
}

function makeContext() {
  const loads = new Map();

  watcher = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        watcher.unobserve(target);
        loads.get(target)();
      }
    },
    { root: byId("page"), rootMargin: "300px" },
  );

  return {
    manifest,
    values: view.values,
    first: [],
    get state() {
      return view.state;
    },
    set state(state) {
      view.state = state;
    },
    get width() {
      return view.width;
    },
    get theme() {
      return view.theme;
    },
    address(entry, state, values = view.values) {
      return makeFrameAddress(entry, { state, theme: view.theme, values });
    },
    focusPage: () => byId("main").focus(),
    save,
    makeLink,
    whenNear(element, load) {
      loads.set(element, load);
      watcher.observe(element);
    },
  };
}

// The menu's sections, in order. An entry's kind puts it in one, and its group in a folder there.
const SECTIONS = [
  { kind: "foundation", title: "Foundations", empty: "No foundations yet." },
  { kind: "component", title: "Components", empty: "No components yet.", overview: "Overview" },
  { kind: "page", title: "Pages", empty: "No pages yet." },
  { kind: "prototype", title: "Prototypes", empty: "No prototypes yet." },
];

/** Sections start open and their folders closed, but for the one that holds the entry on show. */
function drawMenu() {
  const search = byId("search").value.trim().toLowerCase();
  const found = manifest.entries.filter((entry) => entry.title.toLowerCase().includes(search));
  const makeItem = (id, title) => makeLink(id, { textContent: title, "aria-current": id === view.id ? "page" : null });
  const holdsShown = (entries) => entries.some((entry) => entry.id === view.id);

  const sections = SECTIONS.map(({ kind, title, empty, overview }) => {
    const entries = found.filter((entry) => entry.kind === kind);

    if (entries.length === 0 && search) return null;

    const groups = [...new Set(entries.map((entry) => entry.group ?? ""))];
    const items = groups.flatMap((group) => {
      const members = entries.filter((entry) => (entry.group ?? "") === group);
      const links = members.map((entry) => makeItem(entry.id, entry.title));

      if (!group) return links;

      const fold = {
        key: `nav:${kind}/${group}`,
        title: group,
        className: "folder",
        isForced: Boolean(search) || holdsShown(members),
        isOpenByDefault: false,
      };

      return [makeFold(fold, ...links)];
    });

    if (entries.length === 0) items.push(makeElement("p", { className: "empty", textContent: empty }));
    else if (overview && !search) items.unshift(makeItem("", overview));

    const isForced = Boolean(search) || holdsShown(entries);

    return makeFold({ key: `nav:${kind}`, title, className: "section", isForced }, ...items);
  }).filter(Boolean);
  const none = makeElement("p", { className: "empty", textContent: "No entry matches." });

  byId("menu").replaceChildren(...(sections.length > 0 ? sections : [none]));
}

function draw() {
  for (const preview of previews) preview.destroy();
  watcher?.disconnect();

  const entry = findEntry(view.id);
  const context = makeContext();
  const drawn = renderPage(entry, context);

  previews = drawn.previews;
  byId("page").replaceChildren(drawn.page);
  byId("page").scrollTop = 0;
  document.title = `${entry?.title ?? "All components"} · ${manifest.title}`;
  drawMenu();
  showSize();
  setMenu(false);

  return Promise.all(context.first);
}

// A narrow window lays the menu over the page, closed until asked for. A wide one keeps it beside
// the page, and remembers when it was folded away.
const narrow = matchMedia("(max-width: 760px)");
const isMenuShown = () =>
  narrow.matches ? document.querySelector("nav").classList.contains("open") : !document.documentElement.dataset.nav;

function showMenuButton() {
  byId("menu-button").setAttribute("aria-expanded", String(isMenuShown()));
}

/** Opens or closes the menu a narrow window lays over the page. */
function setMenu(isOpen) {
  document.querySelector("nav").classList.toggle("open", isOpen);
  showMenuButton();
}

function toggleMenu() {
  if (narrow.matches) return setMenu(!isMenuShown());
  if (isMenuShown()) document.documentElement.dataset.nav = "closed";
  else delete document.documentElement.dataset.nav;
  localStorage.setItem("preview-nav", document.documentElement.dataset.nav ?? "");
  showMenuButton();
}

narrow.addEventListener("change", showMenuButton);

byId("title").textContent = manifest.title;
setUpSize();
showProblems(manifest.problems);

byId("theme").onchange = (event) => {
  view.theme = event.target.checked ? "dark" : "light";
  document.documentElement.dataset.theme = view.theme;
  localStorage.setItem("preview-theme", view.theme);
  save();
  for (const preview of previews) preview.refresh?.();
};

byId("search").oninput = drawMenu;
byId("menu-button").onclick = toggleMenu;

byId("home").onclick = (event) => {
  event.preventDefault();
  navigate("");
};

addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !narrow.matches || !isMenuShown()) return;
  setMenu(false);
  byId("menu-button").focus();
});

// Back and Forward move between entries. The size and the theme stay as chosen last.
addEventListener("popstate", () => {
  const query = new URLSearchParams(location.search);

  query.set("width", view.width);
  query.set("theme", view.theme);
  history.replaceState(null, "", `./?${query}`);
  showOtherPage();
});

await Promise.race([show(), new Promise((resolve) => setTimeout(resolve, BOOT_LIMIT_MS))]);
byId("boot").classList.add("done");
setTimeout(() => byId("boot").remove(), 250);
