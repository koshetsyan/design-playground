// The line at the foot of an entry's page that says where a link would have gone. It is drawn in the
// page, so that a page opened alone has it too, and in a shadow tree with its own colors, so that
// the project's styles do not reach it.

const STYLES = `
  :host {
    all: initial;
    position: fixed;
    z-index: 2147483647;
    bottom: 12px;
    left: 12px;
    right: 12px;
    display: flex;
    justify-content: center;
    pointer-events: none;
    --back: #16171d;
    --ink: #ffffff;
  }
  :host([data-theme="dark"]) {
    --back: #ebecf2;
    --ink: #16171d;
  }
  div div {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 520px;
    padding: 6px 6px 6px 14px;
    border-radius: 10px;
    background: var(--back);
    color: var(--ink);
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.3);
    font: 14px/1.4 system-ui, sans-serif;
    overflow-wrap: anywhere;
    pointer-events: auto;
  }
  span {
    min-width: 0;
  }
  button {
    flex: none;
    min-width: 32px;
    min-height: 32px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  button:focus-visible {
    outline: 2px solid currentColor;
  }
  @media (pointer: coarse) {
    button {
      min-width: 44px;
      min-height: 44px;
    }
  }
`;

const make = (tag, properties = {}) => Object.assign(document.createElement(tag), properties);

export function makeNotice() {
  const host = document.createElement("preview-notice");
  // It is there from the start, so that what is put in it is announced.
  const region = make("div", { role: "status" });
  const clear = () => region.replaceChildren();

  host.attachShadow({ mode: "open" }).append(make("style", { textContent: STYLES }), region);
  document.documentElement.append(host);

  return {
    clear,
    setTheme: (theme) => (host.dataset.theme = theme),
    /** Shows one line in place of the last. `link` is the one that was pressed. */
    show(link, text) {
      const close = make("button", { type: "button", textContent: "✕", ariaLabel: "Close" });
      const box = make("div");

      close.onclick = clear;
      box.append(make("span", { textContent: text }), close);
      // A modal dialog covers the page around it, so a line about its link goes inside it. The line
      // is moved only then, since a region that moves may not be announced.
      const home = link.closest("dialog") ?? document.documentElement;

      if (host.parentNode !== home) home.append(host);
      region.replaceChildren(box);
    },
  };
}
