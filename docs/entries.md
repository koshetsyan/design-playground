# Add entries

An entry is one thing that the playground shows: a foundation (colors, type), a component, a page or
a prototype. This document adds each kind to your folder. It takes [install.md](install.md) as done.

The examples use a folder named `design` at the project's root. Run every command from the root.
`<tool>` is where the tool is: `node_modules/design-playground` or `../design-playground`, as in
[step 2 of install.md](install.md#step-2-install).

## How it fits together

1. `design/manifest.json` lists the entries.
2. Each entry has one HTML page in `design/`, or one picture.
3. The page draws the thing with your project's own styles and code, over made-up data.

One `manifest.json` holds all the entries, in its `entries` array:

```json
{
  "title": "My design system",
  "entries": []
}
```

The objects below go into that array, with a comma between two of them. The `kind` of an entry puts
it in the menu's section: `foundation`, `component`, `page` or `prototype`. The
[contract](../kit/CONTRACT.md) lists every field.

After each change, run:

```bash
node <tool>/kit/cli.mjs check design
```

It draws every state of every entry. It ends with `0 failed.`, or says
[what is wrong](#when-an-entry-fails). Then [take pictures](commands.md#shoot) and look at them.

## Rules for every page

1. Import `preview` from `./kit/frame.js`, and call it. The tool serves that file. Do not create or
   copy a `kit` folder. From a page in a folder of `design`, the path is `../kit/frame.js`. A page
   with nothing to draw calls `preview()`.
2. `preview` calls your `draw` function again on each change of theme, option or screen. Draw into
   the same element and replace what is there. Do not append, and do not wipe what a person typed.
3. When `draw` returns, the page counts as drawn, and pictures are taken. If the data loads later,
   or a framework draws later, wait for it inside `draw`: `draw` may be `async`.
4. Use made-up data. Send nothing to a server.
5. A console error or a file that does not load fails `check`.
6. In a component or a foundation, put `data-preview-content` on the element around what you show.
   Its height is the height of the preview.

A page works only when the playground serves it, not when you open the file itself.

## Use your project's styles

The playground serves the files of the folder and no others: an address or a link that leads out of
`design` answers 404. So copy what your pages need into the folder:

```bash
cp style.css design/style.css
```

Copy images and fonts that the stylesheet names too, to the same paths relative to it. Do not edit
the copies, and add them to `.gitignore`. Run the copy again after each change of an original, and
in each new clone of the project, before you check: without the copies, `check` fails. Write the
copy commands down where the project keeps its other commands.

**Dark theme.** The helper sets `data-theme="light"` or `data-theme="dark"` on `<html>`. If your
styles use another switch, set it in `draw`. For a `dark` class:

```js
preview(() => {
  const root = document.documentElement;

  root.classList.toggle("dark", root.dataset.theme === "dark");
});
```

Styles that use `@media (prefers-color-scheme: dark)` follow the theme in pictures. In the
playground, some browsers make them follow the computer in place of the switch. A project with no
dark theme looks the same in both.

## Add a component

This example shows a badge that has two looks, `badge` and `badge badge--warning` in the project's
`style.css`.

Add to `entries`:

```json
{
  "id": "components/badge",
  "kind": "component",
  "title": "Badge",
  "about": "A short label.",
  "source": "style.css",
  "frame": "badge.html",
  "states": [
    { "id": "one", "title": "One badge" },
    { "id": "both", "title": "Both looks", "every": ["look"] }
  ],
  "controls": {
    "look": {
      "kind": "select",
      "options": ["badge", "badge badge--warning"],
      "initial": "badge",
      "about": "The classes of the badge."
    },
    "words": { "kind": "text", "initial": "New", "about": "The words on it." }
  },
  "code": "<span class=\"{look}\">{words}</span>"
}
```

- `controls` are the options that a person changes. `draw` gets their values.
- `states` are fixed views of the entry. The first is shown at first. `every` says that the state
  shows every value of an option, and the page draws them all.
- `code` is the snippet shown under the preview. `{look}` is filled with the option's value.

Write `design/badge.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Badge</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <div
      data-preview-content
      style="display: flex; justify-content: center; gap: 12px; padding: 24px"
    ></div>
    <script type="module">
      import { preview } from "./kit/frame.js";

      const content = document.querySelector("[data-preview-content]");

      function makeBadge(look, words) {
        const badge = document.createElement("span");

        badge.className = look;
        badge.textContent = words;

        return badge;
      }

      preview(({ state, values }) => {
        const looks = state === "both" ? ["badge", "badge badge--warning"] : [values.look];

        content.replaceChildren(...looks.map((look) => makeBadge(look, values.words)));
      });
    </script>
  </body>
</html>
```

## Add a foundation

A foundation shows what the components are made of. Read the values from your stylesheet, so that
the page cannot drift from it.

```json
{
  "id": "foundations/colors",
  "kind": "foundation",
  "title": "Colors",
  "about": "The colors of style.css.",
  "frame": "colors.html",
  "states": [{ "id": "default", "title": "All colors" }]
}
```

`design/colors.html`, for a stylesheet that sets `--ink` and `--accent` on `:root`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Colors</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <ul data-preview-content></ul>
    <script type="module">
      import { preview } from "./kit/frame.js";

      const content = document.querySelector("[data-preview-content]");
      const names = ["--ink", "--accent"];

      // Drawn again on each change of theme, so the values are read again.
      preview(() => {
        const styles = getComputedStyle(document.documentElement);

        content.replaceChildren(
          ...names.map((name) => {
            const row = document.createElement("li");
            const dot = document.createElement("span");

            dot.style.cssText = `display: inline-block; width: 24px; height: 24px; margin-right: 8px;
              background: var(${name}); vertical-align: middle`;
            row.append(dot, `${name}: ${styles.getPropertyValue(name)}`);

            return row;
          }),
        );
      });
    </script>
  </body>
</html>
```

## Add a page with scenarios

A page is one screen. Its `states` are scenarios, such as filled, empty or failed. Opening one loads
the page again, so each starts from its own data. A link to another place goes nowhere, and a notice
says where it would go.

```json
{
  "id": "pages/books",
  "kind": "page",
  "title": "Books",
  "about": "The list of books.",
  "frame": "books.html",
  "states": [
    { "id": "filled", "title": "Filled" },
    { "id": "empty", "title": "Empty" }
  ]
}
```

`design/books.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Books</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <main>
      <h1>Books</h1>
      <ul></ul>
    </main>
    <script type="module">
      import { preview } from "./kit/frame.js";

      // Made-up data, one set for each scenario.
      const BOOKS = { filled: ["The Long Walk", "Salt and Stone"], empty: ["No books yet."] };

      preview(({ state }) => {
        const rows = BOOKS[state].map((title) =>
          Object.assign(document.createElement("li"), { textContent: title }),
        );

        document.querySelector("ul").replaceChildren(...rows);
      });
    </script>
  </body>
</html>
```

## Add a prototype

A prototype is what a person clicks through. It lists its `screens`, and the first is where it
starts. `<a href="#done">` opens the screen `done`, and so does `open("done")` in a script. The
playground adds Back and Restart. A form sends nothing.

```json
{
  "id": "prototypes/borrow",
  "kind": "prototype",
  "title": "Borrow a book",
  "about": "Two screens to click through.",
  "frame": "borrow.html",
  "screens": ["choose", "done"],
  "states": [{ "id": "default", "title": "A reader" }]
}
```

`design/borrow.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Borrow a book</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <main>
      <form data-screen="choose">
        <h1>Borrow a book</h1>
        <label>Your name <input name="name" autocomplete="name" /></label>
        <button type="submit">Borrow</button>
      </form>
      <section data-screen="done">
        <h1>It is yours</h1>
        <p><a href="#choose">Borrow another</a></p>
      </section>
    </main>
    <script type="module">
      import { preview } from "./kit/frame.js";

      preview(({ screen, open }) => {
        document.querySelector("form").onsubmit = (event) => {
          event.preventDefault();
          open("done");
        };

        for (const part of document.querySelectorAll("[data-screen]"))
          part.hidden = part.dataset.screen !== screen;
      });
    </script>
  </body>
</html>
```

## Add a picture

A prototype can be a picture, before there is a page. Put the picture into `design/`, and give
`image` in place of `frame`. It needs no page.

```json
{
  "id": "prototypes/sketch",
  "kind": "prototype",
  "title": "Sketch",
  "about": "A drawing, before there is a page.",
  "image": "sketch.svg",
  "states": [{ "id": "default", "title": "Sketch" }]
}
```

## With a framework

A project with components of a framework builds them into the folder. The playground serves what the
build writes, so the folder to check and serve is the build's output. Three things make it work:

1. The build writes relative addresses, and copies `manifest.json` to the root of its output.
2. The page loads the helper **when it runs**, from the page's address. The build must leave that
   import alone, since the tool serves the file.
3. `draw` renders into one root, the same on each call, and returns when it is on screen.

This is a tested example with React and Vite, for a component in `src/Tag.jsx`:

```jsx
export function Tag({ tone, children }) {
  return (
    <span style={{ border: "2px solid", borderRadius: 4, padding: "2px 8px", color: tone }}>
      {children}
    </span>
  );
}
```

```bash
npm install --save-dev vite @vitejs/plugin-react
```

`design/vite.config.mjs`:

```js
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = (file) => fileURLToPath(new URL(file, import.meta.url));

export default defineConfig({
  root: here("."),
  // Relative addresses, which the playground needs.
  base: "./",
  plugins: [react()],
  build: {
    outDir: here("dist"),
    emptyOutDir: true,
    // Every page of an entry.
    rollupOptions: { input: [here("tag.html")] },
  },
});
```

`design/tag.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Tag</title>
  </head>
  <body>
    <div data-preview-content></div>
    <script type="module" src="./tag.jsx"></script>
  </body>
</html>
```

`design/tag.jsx`:

```jsx
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";

import { Tag } from "../src/Tag.jsx";

// Loaded when the page runs, from the page's address: the tool serves it, so the build leaves it alone.
const { preview } = await import(/* @vite-ignore */ new URL("kit/frame.js", document.baseURI).href);

// One root, drawn into again on each change.
const root = createRoot(document.querySelector("[data-preview-content]"));

preview(({ values }) => {
  // The page counts as drawn when this returns, so React draws at once.
  flushSync(() => root.render(<Tag tone={values.tone}>{values.words}</Tag>));
});
```

`design/public/manifest.json`, which Vite copies into its output:

```json
{
  "title": "My design system",
  "entries": [
    {
      "id": "components/tag",
      "kind": "component",
      "title": "Tag",
      "about": "A short label.",
      "source": "src/Tag.jsx",
      "frame": "tag.html",
      "states": [{ "id": "default", "title": "One tag" }],
      "controls": {
        "tone": {
          "kind": "select",
          "options": ["teal", "crimson"],
          "initial": "teal",
          "about": "Its color."
        },
        "words": { "kind": "text", "initial": "New", "about": "The words on it." }
      }
    }
  ]
}
```

Build, then check the output:

```bash
npx vite build --config design/vite.config.mjs
```

```bash
node <tool>/kit/cli.mjs check design/dist
```

It prints `1 view drawn, 0 failed.` Add `design/dist/` to `.gitignore`, and use `design/dist` as the
folder of every command. Another framework works the same way. With Vue, `await nextTick()` in
`draw`; with Svelte, `await tick()`.

## When an entry fails

`check` prints one line for each view that fails: the entry, the state, the screen, and the reason.

| The line says                                       | What to do                                                                                                               |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `No such file: /x.html`                             | `frame` names no file of the folder. With a framework, build first                                                       |
| `Failed to load resource ... (/x.css)`              | Put that file into the folder                                                                                            |
| `It did not say it was ready within 15 seconds`     | The page never called `preview`, or its script did not load. A syntax error or a wrong import is named after these words |
| Any other message                                   | Your page threw it, or wrote it to the console. Fix that code                                                            |
| Above the views: `components/x: field: must be ...` | The entry breaks the [contract](../kit/CONTRACT.md), and is left out                                                     |
