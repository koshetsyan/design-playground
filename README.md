# Design playground

A small web app for seeing and testing a design system: every component with its states and options,
and whole pages over made-up data, at any screen width, light and dark. It shows a design system; it
is not one.

It is early. It has been tried with a Next.js application and with the plain HTML example here.

## Run it on its own

```bash
git clone https://github.com/koshetsyan/design-playground
```

```bash
cd design-playground
```

```bash
pnpm install
```

```bash
pnpm start
```

Open http://localhost:4400. To serve your own folder:

```bash
node kit/server.mjs path/to/folder
```

It listens to this computer only. Add `--host=0.0.0.0` in a container.

## Make your own entry

A folder holds a `manifest.json` and one page for each entry. `examples/basic` is the smallest
working one. An entry names its page, its states and its options:

```json
{
  "id": "components/button",
  "kind": "component",
  "title": "Button",
  "group": "Actions",
  "about": "Starts an action.",
  "frame": "/button.html",
  "states": [{ "id": "default", "title": "One button" }],
  "controls": { "label": { "kind": "text", "initial": "Save", "about": "The words on it." } }
}
```

The page draws it, and `frame.js` does the rest:

```html
<div data-preview-content></div>
<script type="module">
  import { preview } from "/kit/frame.js";

  preview(({ state, values }) => {
    document.querySelector("[data-preview-content]").textContent = values.label;
  });
</script>
```

Every field is in [`kit/CONTRACT.md`](kit/CONTRACT.md).

## Add it to a project

Copy the `kit/` folder into the project and serve the addresses in
[`kit/CONTRACT.md`](kit/CONTRACT.md) from the application's own development server, so that the
components you see are the real ones. In a JavaScript server, `serve.mjs` answers the workbench's
files. In Next.js:

```ts
// app/route.ts
import path from "node:path";
import { readWorkbenchFile } from "../kit/serve.mjs";

export function GET() {
  return readWorkbenchFile(path.join(process.cwd(), "kit"), "index.html");
}
```

```ts
// app/kit/[file]/route.ts
import path from "node:path";
import { readWorkbenchFile } from "../../../kit/serve.mjs";

export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  return readWorkbenchFile(path.join(process.cwd(), "kit"), (await context.params).file);
}
```

`highlightCode`, also in `serve.mjs`, answers `/highlight` with Shiki, to color the code.

The project then writes its own `/manifest.json` and one frame page for each entry. Another stack
serves the same addresses its own way.

## Screenshots and checks

With a preview running:

```bash
pnpm exec playwright install chromium
```

```bash
pnpm shoot
```

It saves one screenshot for each entry, state, width and theme into `shots/`, and writes
`shots/report.json` with sideways overflow, targets under 24×24, accessibility violations and page
errors.

## Not yet

- The workbench reads inside the frames, so both must be served from one address. A separate
  playground server cannot show another server's pages.
- No container image or package: a project copies `kit/`.
- No tests of its own.
- Checked in Chromium only.
