# The contract

The playground serves one folder of static files: `manifest.json`, which lists the entries, and the
pages that it names. Any framework, or hand-written HTML, can make the folder. The addresses in it
are relative, so the same folder works at the root of an address and under a path.

`examples/basic` is a small folder that keeps the contract.

## What is served

`design-playground serve <folder>` answers `GET` with files.

| Path             | Answer                  |
| ---------------- | ----------------------- |
| `/`              | The workbench           |
| `/kit/<file>`    | A file of `kit/browser` |
| `/manifest.json` | The folder's list       |
| `/<file>`        | A file of the folder    |

`/kit/highlight/<file>` is a file of the `lib` folder of `sugar-high`, which colors the code.

- `kit/` at the start of a path always means the tool's files, so a folder cannot use that name.
- A missing file, a folder, a file or a folder whose name starts with a dot, and a link that leaves
  the served folder are a 404. The page of a 404 carries the error mark.
- The folder is read on each request, so it may be built while the server runs.
- Any method but `GET` is a 405. There is no sign-in. The server listens to this computer only,
  unless told otherwise.

## `manifest.json`

```json
{
  "title": "Acme design system",
  "widths": [320, 390, 768, 1024, 1440],
  "entries": [
    {
      "id": "components/button",
      "kind": "component",
      "title": "Button",
      "group": "Actions",
      "about": "Starts an action.",
      "source": "src/components/button.tsx",
      "frame": "button.html",
      "states": [
        { "id": "default", "title": "One button" },
        { "id": "disabled", "title": "Disabled", "values": { "disabled": true } }
      ],
      "controls": {
        "disabled": { "kind": "boolean", "initial": false, "about": "Cannot be pressed." }
      },
      "code": "<Button{?disabled: disabled} />"
    }
  ]
}
```

A field that is not in these tables is a mistake, so that a misspelled one is found.

### The list

| Field     | Rule                                                                                          |
| --------- | --------------------------------------------------------------------------------------------- |
| `title`   | Optional. A non-empty string. Default `Design system`                                         |
| `widths`  | Optional. Whole numbers from 240 to 2560, at least one. Default `[320, 390, 768, 1024, 1440]` |
| `entries` | Required. An array of entries                                                                 |

### An entry

| Field       | Rule                                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------- |
| `id`        | Required. Lowercase letters, digits and `-`, in parts divided by `/`. No two entries share one       |
| `kind`      | Required. The menu's section: `foundation`, `component`, `page` or `prototype`                       |
| `title`     | Required. A non-empty string                                                                         |
| `about`     | Required. A non-empty string                                                                         |
| `frame`     | The page, a file of the folder: no scheme, no leading `/`, no `..`, `?` or `#`, not under `kit/`     |
| `image`     | A picture in place of the page, a file under the rule of `frame`. An entry has one of the two        |
| `screens`   | Optional, for a `prototype` with a `frame`. Names like state ids, none twice. The first is the start |
| `states`    | Required. At least one state. The first is the default. A page and a prototype call them scenarios   |
| `group`     | Optional string. A folder inside the section                                                         |
| `source`    | Optional string. Where the thing shown is written                                                    |
| `controls`  | Optional. The options that a reader changes, by name. A name holds letters, digits and `_`           |
| `code`      | Optional string. A snippet, filled from the options (see below)                                      |
| `props`     | Optional. Props without an option: `{ "name", "type", "about" }`, all strings                        |
| `usage`     | Optional. Lines of guidance, as strings                                                              |
| `height`    | Optional number, 0 or more. The least height of the stage, for what floats above the page            |
| `thumbnail` | Optional. Option values that the overview's picture is drawn with                                    |

In `code`, `{name}` is an option's value. `{?name:text}` stays while a boolean option is on, and
`{?name=value:text}` while the option has that value.

### A state

| Field    | Rule                                                                                                  |
| -------- | ----------------------------------------------------------------------------------------------------- |
| `id`     | Required. Lowercase letters, digits and `-`. No two states of an entry share one                      |
| `title`  | Required. A non-empty string                                                                          |
| `about`  | Optional string                                                                                       |
| `code`   | Optional string. A snippet in place of the entry's                                                    |
| `values` | Optional. Option values that the state sets. Each name is a control, and each value fits that control |
| `every`  | Optional. Names of controls whose every value the state shows                                         |

### A control

| Field     | Rule                                                                              |
| --------- | --------------------------------------------------------------------------------- |
| `kind`    | Required: `select`, `boolean` or `text`                                           |
| `about`   | Required. What the option does, as a non-empty string                             |
| `initial` | Required. A value that fits: the value of an option, `true` or `false`, or a text |
| `options` | For a `select` alone, and required there: at least one option                     |

An option is its value, as a non-empty string, or an object for a value with a mark:

| Field   | Rule                                                                              |
| ------- | --------------------------------------------------------------------------------- |
| `value` | Required. A non-empty string                                                      |
| `color` | Optional. A CSS color, shown as a dot                                             |
| `icon`  | Optional. A picture, a file of the folder under the rule of `frame`, 16 px square |

`initial`, a state's `values` and `thumbnail` name the value. Up to four options are joined buttons,
and more are a dropdown, which alone shows the dots and the icons. An icon is drawn as it is, so it
has to show on a light ground and on a dark one.

### Problems

An entry that breaks a rule is left out, and the others stay. Each wrong entry gives one problem:
its id, the first wrong field and what is wrong, such as
`components/button: controls.size.initial: must be one of small, large`. An entry with no usable id
is named by its place, such as `entries[2]`. Two entries with one id are both left out. A wrong
field of the list itself takes its default.

`design-playground list <folder>` prints the problems, as `check` and `shoot` do, and `serve` prints
them once when it starts.

## An entry's page

The playground opens `<frame>?entry=<id>&state=<id>&theme=<light|dark>&c.<option>=<value>`. The page
shows the entry alone, so the window's width is the entry's width. It uses made-up data only, and a
load starts again from the state's data. An address with `screen=<name>` opens that screen of a
prototype. An entry with an `image` needs no page: the playground draws it with `kit/image.html`.

The page imports the helper by an address relative to itself, `./kit/frame.js` at the folder's root:

```html
<div data-preview-content></div>
<script type="module">
  import { preview } from "./kit/frame.js";

  preview(({ state, values }) => {
    document.querySelector("[data-preview-content]").textContent = `${state}: ${values.label}`;
  });
</script>
```

`preview(draw)` does the rest:

- It sets `data-theme` on `<html>` to `light` or `dark`.
- It calls `draw` with `{ entry, state, screen, values, open }`. A value is what the state sets,
  else what the reader chose, else the initial value. A boolean option is `true` or `false`.
  `screen` is the screen of a prototype, or `""`, and `open(name)` moves to another screen.
- When `draw` returns, or what it returns resolves, the page counts as drawn and pictures are taken.
  What it shows, data included, is on screen by then.
- It calls `draw` again on every change of theme, options or screen, with no load, and one draw at a
  time. `draw` may return a promise. A later draw must not wipe what a person did on the same
  screen.
- It keeps the focus out of the page until the reader goes in, as below.
- It keeps links and forms in the page, as below.
- It sets the marks below.

A page with nothing to draw calls `preview()`.

### Focus

A page in the playground never takes the focus from a control of the playground: the reader goes
into the page by a press or by Tab. Until then, the helper leaves out the script's `focus()` and
`select()`, and after a shown dialog or popover it puts the focus back on the control. With no
control focused, a shown dialog may take it. Once the reader is in the page, all of them work as
usual. A page opened alone is not held back. Nor is an `autofocus` attribute, which Safari follows
in a frame, so an entry moves the focus by script instead.

### Links and forms

An entry leads nowhere, with no code of its own for it:

- `<a href="#name">` opens the screen of that name. Another `#` link and a `javascript:` link stay
  with the browser.
- Any other link goes nowhere, and a notice at the foot of the page says where it would go.
- A form sends nothing. A form of a dialog, with `method="dialog"`, still closes it.
- A click or a submit that the page itself handled, with `preventDefault()`, is left alone.

A page that moves by script is not held back, such as by setting `location` or by calling
`form.submit()`. Nor is a form inside a shadow tree.

### Between a page and the playground

| What                              | Meaning                                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------------------------- |
| `data-preview-ready` on `<html>`  | The first draw is done                                                                          |
| `data-preview-error="<reason>"`   | On `<html>`: the page threw, lost a promise, or has no entry. Read it before the ready mark     |
| `data-preview-content`            | On one element of a component or a foundation, whose height is the entry's height               |
| `data-preview-thumbnail`          | Set on `<html>` by the workbench for a picture of the overview. The page may center its content |
| `data-preview-back`               | On `<html>`: there is a screen to go back to                                                    |
| `{ type: "preview:update", ... }` | A message with `theme` and `values`, from the same origin, that the helper draws again with     |
| `{ type: "preview:back" }`        | A message from the same origin that takes a prototype one screen back                           |

A page whose script does not load, for a syntax error or a missing import, never says that it is
ready.

A page whose script loops forever freezes the whole tab, since a frame shares its thread: close the
tab and run `design-playground check`, which names an entry that freezes as it loads.
