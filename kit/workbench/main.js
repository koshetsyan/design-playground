// The shell: the header's size and theme, the menu and the address. The pages are in pages.js.

import { BASE, makeElement, makeFold, renderPage } from "./pages.js";

const FILL = "fill";
const CUSTOM = "custom";
const BOOT_LIMIT_MS = 15_000;

const byId = (id) => document.getElementById(id);
const nameSize = (width) => (width < 500 ? "Phone" : width < 900 ? "Tablet" : width < 1200 ? "Laptop" : "Desktop");

const manifest = await fetch(`${BASE}/manifest.json`)
  .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
  .catch((error) => {
    byId("boot-text").textContent = `The manifest did not load (${error.message}).`;
    throw error;
  });

const view = { id: "", state: "", width: FILL, values: {}, theme: document.documentElement.dataset.theme };
let previews = [];
let watcher = null;

function readAddress() {
  const query = new URLSearchParams(location.search);

  view.id = query.get("id") ?? "";
  view.state = query.get("state") ?? "";
  view.width = query.get("width") ?? localStorage.getItem("preview-width") ?? FILL;
  view.values = Object.fromEntries(
    [...query].filter(([name]) => name.startsWith("c.")).map(([name, value]) => [name.slice(2), value]),
  );
}

function makeQuery(id) {
  const query = new URLSearchParams();

  if (id) query.set("id", id);

  if (id && id === view.id) {
    if (view.state) query.set("state", view.state);
    for (const [name, value] of Object.entries(view.values)) query.set(`c.${name}`, value);
  }

  if (view.width !== FILL) query.set("width", view.width);
  query.set("theme", view.theme);

  return `${BASE || "/"}?${query}`;
}

function save() {
  history.replaceState(null, "", makeQuery(view.id));
}

function navigate(id) {
  history.pushState(null, "", makeQuery(id));
  readAddress();
  draw();
}

function makeLink(id, properties, ...children) {
  const link = makeElement("a", { ...properties, href: makeQuery(id) }, ...children);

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

  byId("width").value = isListed ? view.width : CUSTOM;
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
  const select = byId("width");
  const input = byId("custom-width");
  const sizes = manifest.widths.map((width) =>
    makeElement("option", { value: String(width), textContent: `${nameSize(width)} · ${width}` }),
  );

  select.append(
    makeElement("option", { value: FILL, textContent: "Fill the space" }),
    ...sizes,
    makeElement("option", { value: CUSTOM, textContent: "Custom…" }),
  );

  select.onchange = () => {
    input.hidden = select.value !== CUSTOM;
    if (select.value !== CUSTOM) return setWidth(select.value);
    input.value = view.width === FILL ? "390" : view.width;
    input.focus();
    setWidth(input.value);
  };

  input.oninput = () => {
    if (Number(input.value) >= 240) setWidth(input.value);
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
      const query = new URLSearchParams({ state, theme: view.theme });

      for (const [name, value] of Object.entries(values)) query.set(`c.${name}`, value);

      return `${BASE}${entry.frame}?${query}`;
    },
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
  { kind: "foundation", title: "Foundations" },
  { kind: "component", title: "Components", overview: "Overview" },
  { kind: "page", title: "Pages" },
  { kind: "prototype", title: "Prototypes" },
];

/** Sections start open and their folders closed, but for the one that holds the entry on show. */
function drawMenu() {
  const search = byId("search").value.trim().toLowerCase();
  const found = manifest.entries.filter((entry) => entry.title.toLowerCase().includes(search));
  const makeItem = (id, title) => makeLink(id, { textContent: title, "aria-current": id === view.id ? "page" : null });
  const holdsShown = (entries) => entries.some((entry) => entry.id === view.id);

  const sections = SECTIONS.map(({ kind, title, overview }) => {
    const entries = found.filter((entry) => entry.kind === kind);

    if (entries.length === 0) return null;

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

    if (overview && !search) items.unshift(makeItem("", overview));

    const isForced = Boolean(search) || holdsShown(entries);

    return makeFold({ key: `nav:${kind}`, title, className: "section", isForced }, ...items);
  });

  byId("menu").replaceChildren(...sections.filter(Boolean));
}

function draw() {
  for (const preview of previews) preview.destroy();
  watcher?.disconnect();

  const entry = manifest.entries.find((candidate) => candidate.id === view.id);
  const context = makeContext();
  const drawn = renderPage(entry, context);

  previews = drawn.previews;
  byId("page").replaceChildren(drawn.page);
  byId("page").scrollTop = 0;
  document.title = `${entry?.title ?? "All components"} · ${manifest.title ?? "Design system"}`;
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

byId("title").textContent = manifest.title ?? "Design system";
setUpSize();
byId("theme").checked = view.theme === "dark";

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

addEventListener("popstate", () => {
  readAddress();
  draw();
});

readAddress();
await Promise.race([draw(), new Promise((resolve) => setTimeout(resolve, BOOT_LIMIT_MS))]);
byId("boot").classList.add("done");
setTimeout(() => byId("boot").remove(), 250);
