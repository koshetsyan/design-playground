// What the workbench's modules make their parts of.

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

/** Text with its `code` spans marked up. */
export const prose = (text) =>
  text.split("`").map((part, index) => (index % 2 ? makeElement("code", { textContent: part }) : part));

/** Says a line to a screen reader. The region is emptied first, so that the same line is said again. */
export function announce(text) {
  const region = document.getElementById("announcements");

  region.textContent = "";
  requestAnimationFrame(() => (region.textContent = text));
}
