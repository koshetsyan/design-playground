// One preview of one entry. A new address loads in a hidden frame that replaces the shown one once
// drawn, so switching never flashes a blank. The theme and the controls reach a drawn frame as a
// message, with no load at all.

import { readyLimitMs } from "./entries.js";

const POLL_MS = 30;
const SETTLE_MS = 60;
const SLOW_MS = 150;
const NOT_READY = `It did not say it was ready within ${readyLimitMs / 1000} seconds.`;

const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

/** Why the page of a frame failed, null when it drew, and undefined while it has said neither. */
function readMark(frame) {
  const root = frame.contentDocument?.documentElement;

  if (root?.hasAttribute("data-preview-error")) return root.getAttribute("data-preview-error");

  return root?.hasAttribute("data-preview-ready") ? null : undefined;
}

export class Preview {
  /**
   * `height` is "content" to follow the entry, or "fill" to take the box it is given. `minHeight`
   * leaves room for what floats above the content; `thumbnail` tells the frame to center it.
   * `onFailure` is told why, at which address and whether the frame was on screen, once for each
   * failure, and `onBackChange` whether the shown frame has a screen to go back to.
   */
  constructor(settings) {
    const { title, width = "fill", height = "content", minHeight = 0, thumbnail = false } = settings;
    const { onFailure = () => {}, onBackChange = () => {} } = settings;

    this.title = title;
    this.minHeight = minHeight;
    this.thumbnail = thumbnail;
    this.width = width;
    this.height = height;
    this.onFailure = onFailure;
    this.onBackChange = onBackChange;
    this.contentHeight = 80;
    this.request = 0;
    this.shown = null;
    this.pending = null;
    this.latest = null;

    this.element = document.createElement("div");
    this.element.className = "preview";
    this.stage = document.createElement("div");
    this.stage.className = "stage";
    this.viewport = document.createElement("div");
    this.viewport.className = "viewport";
    this.spinner = document.createElement("span");
    this.spinner.className = "spinner";
    this.note = document.createElement("p");
    this.note.className = "width-note";
    this.note.hidden = true;
    this.stage.append(this.viewport, this.spinner);
    this.element.append(this.stage, this.note);

    this.observer = new ResizeObserver(() => this.fit());
    this.observer.observe(this.stage);
  }

  /** Resolves once the entry at `address` is on screen, or has failed. */
  async load(address) {
    const request = ++this.request;

    this.pending?.remove();

    const frame = document.createElement("iframe");

    frame.title = this.title;
    frame.className = "pending";
    frame.inert = true;
    frame.src = address;
    this.pending = frame;
    this.latest = null;
    if (!this.shown) this.stage.append(this.spinner);
    this.viewport.append(frame);
    this.fit();

    const slow = setTimeout(() => this.element.classList.add("busy"), SLOW_MS);
    const deadline = Date.now() + readyLimitMs;
    let failure;

    while (request === this.request) {
      failure = readMark(frame);
      if (failure !== undefined || Date.now() >= deadline) break;
      await pause(POLL_MS);
    }

    if (failure === null) {
      if (this.thumbnail) frame.contentDocument?.documentElement.setAttribute("data-preview-thumbnail", "");
      await pause(SETTLE_MS);
      await nextPaint();
    }

    clearTimeout(slow);
    if (request !== this.request) return;
    if (failure !== null) return this.fail(failure ?? NOT_READY, frame);

    this.shown?.remove();
    this.shown = frame;
    this.pending = null;
    frame.className = "";
    frame.inert = false;
    this.spinner.remove();
    this.element.classList.remove("busy");
    this.follow(frame);
    if (this.latest) this.send(this.latest);
    this.watchMarks(frame);
  }

  // The frame goes, so that the next choice loads anew.
  fail(reason, frame) {
    const wasShown = this.shown === frame;

    this.viewport.replaceChildren();
    this.shown = null;
    this.pending = null;
    this.spinner.remove();
    this.element.classList.remove("busy");
    this.fit();
    this.onBackChange(false);
    this.onFailure(reason, frame.getAttribute("src"), wasShown);
  }

  // A drawn page says when it has a screen to go back to, and it can still fail, such as on a
  // change of an option. A failure of a frame that another is about to replace is not worth keeping.
  watchMarks(frame) {
    const root = frame.contentDocument.documentElement;
    const check = () => {
      if (this.shown !== frame) return;
      this.onBackChange(root.hasAttribute("data-preview-back"));
      if (!this.pending && root.hasAttribute("data-preview-error")) this.fail(readMark(frame), frame);
    };
    const marks = { attributeFilter: ["data-preview-error", "data-preview-back"] };

    new frame.contentWindow.MutationObserver(check).observe(root, marks);
    check();
  }

  /** Takes the shown frame one screen back. It does nothing on the first screen. */
  back() {
    this.shown?.contentWindow.postMessage({ type: "preview:back" }, location.origin);
  }

  /**
   * Changes the theme and the controls. False where only a load can show them: no frame is on screen
   * or on its way.
   */
  update(theme, values) {
    this.latest = { theme, values };

    return this.send(this.latest) || this.pending !== null;
  }

  send(change) {
    const frame = this.shown;

    if (!frame?.contentDocument?.documentElement.hasAttribute("data-preview-ready")) return false;
    frame.contentWindow.postMessage({ type: "preview:update", ...change }, location.origin);

    return true;
  }

  // The entry may draw its content anew, as it does when an option changes, so the element to
  // measure is looked up again on every change.
  follow(frame) {
    const page = frame.contentDocument;

    if (this.height !== "content" || !page?.querySelector("[data-preview-content]")) return this.fit();

    let content = null;
    const measure = () => {
      if (!content.isConnected) return;
      this.contentHeight = content.offsetHeight;
      this.fit();
    };
    const sizes = new frame.contentWindow.ResizeObserver(measure);
    const watch = () => {
      const current = page.querySelector("[data-preview-content]");

      if (!current || current === content) return;
      content = current;
      sizes.disconnect();
      sizes.observe(content);
      measure();
    };

    new frame.contentWindow.MutationObserver(watch).observe(page.body, { childList: true, subtree: true });
    watch();
  }

  setWidth(width) {
    this.width = width;
    this.fit();
  }

  fit() {
    const room = this.stage.clientWidth;

    if (room === 0) return;

    const width = this.width === "fill" ? room : Number(this.width);
    const scale = Math.min(1, room / width);
    const hasFrame = this.viewport.children.length > 0;

    this.note.hidden = !hasFrame || scale === 1;
    this.note.textContent = `${width} px wide, shown at ${Math.floor(scale * 100)}%`;

    if (!hasFrame) {
      this.viewport.style.height = "0";

      return;
    }

    const height =
      this.height === "fill" ? this.stage.clientHeight / scale : Math.max(this.contentHeight, this.minHeight);

    this.viewport.style.width = `${width * scale}px`;
    this.viewport.style.height = `${height * scale}px`;

    for (const frame of this.viewport.children) {
      Object.assign(frame.style, { width: `${width}px`, height: `${height}px`, transform: `scale(${scale})` });
    }
  }

  destroy() {
    this.request += 1;
    this.observer.disconnect();
  }
}
