// A list of values behind a button. The list is a popover: it lies in the top layer, so that nothing
// cuts it off, and the browser closes it on Escape and on a press outside.

import { announce, makeElement } from "./elements.js";

const TYPING_PAUSE_MS = 600;
const NARROWEST = 180;
const TALLEST = 448;
const EDGE = 8;
const GAP = 4;

let lists = 0;

/**
 * One line of a list. `icon` is the address of a picture, and `color` a CSS color.
 *
 * @typedef {{ value: string, label: string, color?: string, icon?: string }} DropdownItem
 */

function makeMark({ color, icon }) {
  const dot = color ? makeElement("span", { className: "dot" }) : null;

  // Set as a background color alone, so that a value from the list cannot load an address.
  if (dot) dot.style.backgroundColor = color;

  const picture = icon ? makeElement("img", { src: icon, alt: "" }) : null;

  return makeElement("span", { className: "mark" }, dot, picture);
}

// Under the button where it fits, else above it, and never past the window's edge.
function place(popup, button) {
  const box = button.getBoundingClientRect();

  // Measured from the corner, so that the last place does not narrow it.
  Object.assign(popup.style, { left: "0", top: "0", maxHeight: "", minWidth: `${Math.max(box.width, NARROWEST)}px` });

  const below = innerHeight - box.bottom - GAP - EDGE;
  const above = box.top - GAP - EDGE;
  const isBelow = below >= popup.offsetHeight || below >= above;

  popup.style.maxHeight = `${Math.min(TALLEST, isBelow ? below : above)}px`;
  popup.style.left = `${Math.max(EDGE, Math.min(box.left, innerWidth - popup.offsetWidth - EDGE))}px`;
  popup.style.top = `${isBelow ? box.bottom + GAP : box.top - GAP - popup.offsetHeight}px`;
}

/**
 * `held` gives why the list may not open now, or null. `select` shows a value as the chosen one,
 * with `text` in place of its name on the button.
 *
 * @param {{ label: string, items: DropdownItem[], selected: string, onPick: (value: string) => void,
 *   describedBy?: string, held?: () => string | null }} settings
 * @returns {{ element: HTMLElement, select: (value: string, text?: string) => void }}
 */
export function makeDropdown({ label, items, selected, onPick, describedBy, held = () => null }) {
  const id = `list-${++lists}`;
  const face = makeElement("span");
  const button = makeElement(
    "button",
    {
      type: "button",
      className: "dropdown",
      "aria-haspopup": "listbox",
      "aria-expanded": "false",
      "aria-controls": id,
      "aria-describedby": describedBy,
    },
    face,
  );
  const hasMarks = items.some((item) => item.color || item.icon);
  const rows = items.map((item) => {
    const row = makeElement(
      "div",
      { role: "option", tabindex: "-1" },
      hasMarks ? makeMark(item) : null,
      makeElement("span", { textContent: item.label }),
    );

    row.onclick = () => pick(item.value);

    return row;
  });
  const list = makeElement("div", { id, role: "listbox", "aria-label": label }, ...rows);
  const popup = makeElement("div", { className: "popup", popover: "auto" }, list);
  let current;
  let openedAt;
  let typed = "";
  let typedAt = 0;

  // The browser then knows whose list it is, and does not take a press on the button for one outside.
  button.popoverTargetElement = popup;

  const isOpen = () => popup.matches(":popover-open");
  const hide = () => isOpen() && popup.hidePopover();
  const close = () => {
    hide();
    button.focus({ preventScroll: true });
  };
  const pick = (value) => {
    close();
    onPick(value);
  };
  // The list is placed once, so it closes when its button moves away from under it.
  const hideIfMoved = () => {
    const now = button.getBoundingClientRect();

    if (now.top !== openedAt.top || now.left !== openedAt.left) hide();
  };

  function open() {
    const reason = held();

    if (reason) return announce(`${label}: ${reason}`);
    popup.showPopover();
    place(popup, button);
    openedAt = button.getBoundingClientRect();
    addEventListener("scroll", hideIfMoved, true);
    addEventListener("resize", hide);

    const row = rows[items.findIndex((item) => item.value === current)] ?? rows[0];

    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: "nearest" });
  }

  button.addEventListener("click", (event) => {
    // A held list must not open, and an open one has to be placed, so the browser does neither.
    event.preventDefault();
    if (isOpen()) close();
    else open();
  });
  button.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    open();
  });

  popup.addEventListener("toggle", (event) => {
    const hasOpened = event.newState === "open";

    button.setAttribute("aria-expanded", String(hasOpened));
    if (hasOpened) return;
    removeEventListener("scroll", hideIfMoved, true);
    removeEventListener("resize", hide);

    // A press outside, on nothing that takes the focus, leaves it on the page around the button.
    const focused = document.activeElement;

    if (!focused || popup.contains(focused) || focused.contains(button)) button.focus({ preventScroll: true });
  });

  list.addEventListener("keydown", (event) => {
    const at = rows.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key];

    if (to !== undefined) {
      event.preventDefault();
      rows[Math.max(0, Math.min(rows.length - 1, to))].focus();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      pick(items[at].value);
    } else if (event.key === "Escape") {
      event.preventDefault();
      // The menu of a narrow window also closes on Escape, and this press is for the list.
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") {
      // The focus goes on from the button.
      close();
    } else if (event.key.length === 1) {
      typed = (Date.now() - typedAt > TYPING_PAUSE_MS ? "" : typed) + event.key.toLowerCase();
      typedAt = Date.now();
      rows[items.findIndex((item) => item.label.toLowerCase().startsWith(typed))]?.focus();
    }
  });

  function select(value, text) {
    const shown = text ?? items.find((item) => item.value === value)?.label ?? value;

    current = value;
    face.textContent = shown;
    button.setAttribute("aria-label", `${label}: ${shown}`);
    button.setAttribute("aria-disabled", String(held() !== null));
    rows.forEach((row, index) => row.setAttribute("aria-selected", String(items[index].value === value)));
  }

  select(selected);

  return { element: makeElement("div", { className: "holder" }, button, popup), select };
}
