# Preview contract

The files in this folder know no framework and no project. Copy them as they are. A project joins by
serving what is below; how it renders is its own business. Without an application, `server.mjs`
serves all of it from a folder, and `frame.js` does a frame's part for a plain page.

## What a project serves

### `GET /` and `GET /kit/<file>`

The files of `workbench/`, with `index.html` at `/`. `serve.mjs` reads them for a JavaScript server.

### `GET /manifest.json`

```json
{
  "title": "Acme design system",
  "widths": [320, 390, 768, 1024, 1440],
  "themes": ["light", "dark"],
  "entries": [
    {
      "id": "components/button",
      "kind": "component",
      "title": "Button",
      "group": "Actions",
      "about": "Starts an action.",
      "source": "src/components/button.tsx",
      "states": [{ "id": "playground", "title": "Playground" }],
      "controls": { "disabled": { "kind": "boolean", "initial": false } },
      "code": "<Button{?disabled: disabled} />",
      "frame": "/frame/components/button"
    }
  ]
}
```

| Field       | Meaning                                                                                                                                                               |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`      | The menu's section: `foundation`, `component`, `page` or `prototype`                                                                                                  |
| `group`     | Optional. A folder inside the section                                                                                                                                 |
| `states`    | At least one, the first is the default. Each may have `about`, `code`, `values` (options it sets, over what was chosen) and `every` (options it draws every value of) |
| `controls`  | The options to tweak: `select` (with `options`), `boolean` or `text`, each with `initial` and `about`                                                                 |
| `code`      | A snippet: `{name}` is an option's value, `{?name:text}` is kept while a boolean is on, `{?name=value:text}` while the option has that value                          |
| `props`     | Props without an option: `name`, `type`, `about`                                                                                                                      |
| `usage`     | Lines of guidance                                                                                                                                                     |
| `height`    | The least height of the stage, for what floats above the page                                                                                                         |
| `thumbnail` | Option values the overview's thumbnail is drawn with                                                                                                                  |
| `fragment`  | A page that shows only part of one: whole-page accessibility rules are skipped for it                                                                                 |

### `GET <frame>?state=<id>&theme=<name>&c.<option>=<value>`

- The entry alone, so the window's width is the entry's width.
- A component is one live prototype. A state's `values` win over `c.<option>`.
- The theme applied before the first paint. Fake data only; a load starts again from the state's
  data.
- `data-preview-ready` set on `<html>` once the entry is drawn.
- For a component or a foundation, an element marked `data-preview-content`, whose height is the
  entry's own.
- Optional: `data-preview-live` on `<html>` while the frame listens for
  `{ type: "preview:update", theme, values }`, and applies it without a load.
- Optional: center the content while `<html>` has `data-preview-thumbnail`, which the overview sets.

### `GET /highlight?code=<code>` (optional)

The code as HTML, each token carrying `--shiki-light` and `--shiki-dark` colors. `highlightCode` in
`serve.mjs` answers it with Shiki. Without it, code shows as plain text.

## What the kit gives back

- `workbench/`: an overview, a page per component with its states, options, live prototype and code,
  the foundations, and pages. Size and theme are picked in the header, and hold for every page. Its
  address (`/?id=&state=&c.<option>=&theme=&width=`) reopens a view.
- `shoot.mjs`:
  `node shoot.mjs [id ...] [--state=a,b] [--width=390,1440] [--theme=light] [--option=open=true] [--out=dir] [--base=url]`.
  One screenshot per entry, state, width and theme, and `report.json` with sideways overflow,
  targets under 24×24, axe violations and page errors. It needs `@playwright/test` and
  `@axe-core/playwright`.
