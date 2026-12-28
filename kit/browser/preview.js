// One preview of one entry. A new address loads in a hidden frame that replaces the shown one once
// drawn, so switching never flashes a blank. The theme and the controls reach a drawn frame as a
// message, with no load at all.

const POLL_MS = 30;
const SETTLE_MS = 60;
const GIVE_UP_MS = 60_000;
const SLOW_MS = 150;

const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

export class Preview {
  /**
   * `height` is "content" to follow the entry, or "fill" to take the box it is given. `minHeight`
   * leaves room for what floats above the content; `thumbnail` tells the frame to center it.
   */
  constructor({ title, width = "fill", height = "content", minHeight = 0, thumbnail = false }) {
    this.title = title;
    this.minHeight = minHeight;
    this.thumbnail = thumbnail;
    this.width = width;
    this.height = height;
    this.contentHeight = 80;
    this.request = 0;
    this.shown = null;
    this.pending = null;
    this.latest = null;

    this.element = document.createElement("div");
    this.element.className = "preview";
    this.viewport = document.createElement("div");
    this.viewport.className = "viewport";
    this.spinner = document.createElement("span");
    this.spinner.className = "spinner";
    this.element.append(this.viewport, this.spinner);

    this.observer = new ResizeObserver(() => this.fit());
    this.observer.observe(this.element);
  }

  /** Resolves once the entry at `address` is on screen. */
  async load(address) {
    const request = ++this.request;

    this.pending?.remove();

    const frame = document.createElement("iframe");

    frame.title = this.title;
    frame.className = "pending";
    frame.inert = true;
    frame.src = address;
    this.pending = frame;
    this.viewport.append(frame);
    this.fit();

    const slow = setTimeout(() => this.element.classList.add("busy"), SLOW_MS);
    const deadline = Date.now() + GIVE_UP_MS;

    while (request === this.request && Date.now() < deadline) {
      if (frame.contentDocument?.documentElement?.hasAttribute("data-preview-ready")) break;
      await pause(POLL_MS);
    }

    if (this.thumbnail) frame.contentDocument?.documentElement.setAttribute("data-preview-thumbnail", "");
    await pause(SETTLE_MS);
    await nextPaint();
    clearTimeout(slow);
    if (request !== this.request) return;

    this.shown?.remove();
    this.shown = frame;
    this.pending = null;
    frame.className = "";
    frame.inert = false;
    this.spinner.remove();
    this.element.classList.remove("busy");
    this.follow(frame);
    if (this.latest) this.send(this.latest);
  }

  /** Changes the theme and the controls. False where the frame cannot take them without a load. */
  update(theme, values) {
    this.latest = { theme, values };

    return this.send(this.latest);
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
    const room = this.element.clientWidth;

    if (room === 0) return;

    const width = this.width === "fill" ? room : Number(this.width);
    const scale = Math.min(1, room / width);
    const height =
      this.height === "fill" ? this.element.clientHeight / scale : Math.max(this.contentHeight, this.minHeight);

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
