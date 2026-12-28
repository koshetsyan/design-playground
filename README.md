# Design playground

A small web app for seeing and testing a design system: every component with its states and options,
and whole pages over made-up data, at any screen width, light and dark. It shows a design system; it
is not one.

It is early.

## Run it on its own

It needs Node.js 24 or newer.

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

Open http://127.0.0.1:4400. It shows `examples/basic`. To serve your own folder:

```bash
node kit/cli.mjs serve path/to/folder
```

It listens to this computer only. Add `--host=0.0.0.0` in a container, and `--port` for another
port.

To see the entries of a folder, and what is wrong with its list:

```bash
node kit/cli.mjs list path/to/folder
```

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
  "frame": "button.html",
  "states": [{ "id": "default", "title": "One button" }],
  "controls": { "label": { "kind": "text", "initial": "Save", "about": "The words on it." } }
}
```

The page draws it, and the helper does the rest:

```html
<div data-preview-content></div>
<script type="module">
  import { preview } from "./kit/frame.js";

  preview(({ state, values }) => {
    document.querySelector("[data-preview-content]").textContent = values.label;
  });
</script>
```

A page lists its scenarios as `states`. A prototype may also list its `screens`, which its links
move between, or name an `image` in place of a page. The example has one of each.

Every field is in [`kit/CONTRACT.md`](kit/CONTRACT.md).

## Screenshots and checks

These commands read the folder themselves, with no playground running. They draw with Chromium:

```bash
pnpm exec playwright install chromium
```

Every state and screen of every entry, drawn once, with each one that fails:

```bash
node kit/cli.mjs check examples/basic
```

Pictures in `shots/`, with sideways overflow, small targets too close, accessibility violations and
page errors, as text and in `shots/report.json`:

```bash
node kit/cli.mjs shoot examples/basic --width=390,1440
```

An entry against a running page, with the difference and both pictures in `compared/`:

```bash
node kit/cli.mjs compare examples/basic <id> <address>
```

`node kit/cli.mjs` alone prints every command and its options.

## Change the tool

```bash
pnpm format:check
```

```bash
pnpm test:unit
```

```bash
pnpm exec playwright install --with-deps chromium firefox webkit
```

```bash
pnpm test:browser
```

## Not yet

- No container image.
- No guide to add it to a project.

## License

[MIT](LICENSE)
