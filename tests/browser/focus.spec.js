import { expect, shownFrame, test } from "../support/playground.js";

// A page that draws all of itself anew, shows a dialog and takes the focus, at once and once more a
// moment later, as a framework does that moves it in an effect or after an animation.
const GRABBING = `<!doctype html>
<html lang="en">
  <meta charset="utf-8" />
  <title>Grabbing</title>
  <div data-preview-content></div>
  <script type="module">
    import { preview } from "./kit/frame.js";

    const content = document.querySelector("[data-preview-content]");

    preview(({ state, values }) => {
      content.innerHTML = '<input aria-label="own" /><button>Go</button><dialog>Drawn</dialog>';

      const [field, button, dialog] = content.children;
      const take = () => {
        field.focus();
        field.select();
      };

      // As a menu's button does, which then moves the focus itself.
      button.onpointerdown = (event) => {
        event.preventDefault();
        take();
      };
      dialog.show();
      take();
      setTimeout(() => {
        take();
        content.dataset.taken = [state, values.words, values.loud].join();
      }, 50);
    });
  </script>
</html>`;

const LIST = {
  entries: [
    {
      id: "components/grabbing",
      kind: "component",
      title: "Grabbing",
      about: "Made up for a test.",
      frame: "grabbing.html",
      states: [
        { id: "one", title: "One" },
        { id: "two", title: "Two" },
      ],
      controls: {
        words: { kind: "text", initial: "", about: "What it says." },
        loud: { kind: "boolean", initial: false, about: "Says it loudly." },
      },
    },
  ],
};

test("a page that takes the focus as it draws gets it only once the reader is in it", async ({ page, serveFiles }) => {
  const address = await serveFiles({ "manifest.json": LIST, "grabbing.html": GRABBING });
  const words = page.getByRole("textbox", { name: "words" });
  const loud = page.getByRole("switch", { name: "loud" });
  const two = page.getByRole("button", { name: "Two", exact: true });
  const content = shownFrame(page).locator("[data-preview-content]");
  const taken = (values) => expect(content).toHaveAttribute("data-taken", values);

  await page.goto(`${address}?entry=components/grabbing`);
  await taken("one,,false");
  await words.click();

  for (const [letter, typed] of [
    ["a", "a"],
    ["b", "ab"],
    ["c", "abc"],
  ]) {
    await page.keyboard.press(letter);
    await taken(`one,${typed},false`);
    await expect(words).toBeFocused();
  }

  await loud.focus();
  await page.keyboard.press("Space");
  await taken("one,abc,true");
  await expect(loud).toBeFocused();

  // Another state loads a new page.
  await two.focus();
  await page.keyboard.press("Enter");
  await taken("two,abc,true");
  await expect(two).toBeFocused();

  await content.getByRole("button", { name: "Go" }).click();
  await expect(content.getByRole("textbox", { name: "own" })).toBeFocused();
});
