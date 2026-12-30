# Commands

One command line lists, serves, photographs, checks and compares the entries of a folder. It is run
with Node.js from the project's root:

```bash
node <tool>/kit/cli.mjs <command> <folder>
```

`<tool>` is where the tool is: `node_modules/design-playground` or `../design-playground`, as in
[install.md](install.md). `<folder>` holds `manifest.json`; with a framework, it is the build's
output. The examples below use the tool's own example, `<tool>/examples/basic`.

| Command                                   | Does                                      |
| ----------------------------------------- | ----------------------------------------- |
| [`list <folder> [id]`](#list)             | Says which entries there are              |
| [`check <folder> [id …]`](#check)         | Draws everything once and says what fails |
| [`shoot <folder> [id …]`](#shoot)         | Takes pictures and reports what is wrong  |
| [`compare <folder> <id> <url>`](#compare) | Compares an entry with a running page     |
| [`serve <folder>`](#serve)                | Runs the playground                       |

`node <tool>/kit/cli.mjs` alone prints every command and its options.

**Exit codes**, for every command: `0` done. `1` an entry, or the list, is at fault. `2` the command
is: a wrong option or name, a missing folder, no browser, or an address that does not answer.

`check`, `shoot` and `compare` read the folder themselves, so no playground has to run for them.
They draw with Chromium. If it is missing, they print the command that installs it.

## list

```bash
node <tool>/kit/cli.mjs list <tool>/examples/basic
```

One line for each entry: id, title and number of states, divided by tabs.

```text
components/button	Button	3 states
pages/sign-in	Sign in	2 states
pages/orders	Orders	4 states
prototypes/sign-up	Sign up	2 states
prototypes/sketch	Dashboard sketch	1 state
```

With an id, `list` prints all of that entry as JSON: its states, screens and options.

```bash
node <tool>/kit/cli.mjs list <tool>/examples/basic pages/sign-in
```

A wrong entry is left out, and a line says why, such as
`components/card: title: must be a non-empty string`. The exit code is then 1.

## check

```bash
node <tool>/kit/cli.mjs check <tool>/examples/basic
```

It draws every state of every entry, with every screen of a prototype, once, at 1440 pixels in the
light theme:

```text
16 views drawn, 0 failed.
```

A view fails when its page throws, writes a console error, does not load a file, or does not say
within 15 seconds that it is ready. Each gets a line with the entry, the state, the screen and the
reason, and the exit code is 1:

```text
FAILED components/card default: Data did not come
1 view drawn, 1 failed.
```

Name ids to check those entries alone. `check` has no options. It does not report accessibility or
width; `shoot` does.

## shoot

```bash
node <tool>/kit/cli.mjs shoot <tool>/examples/basic components/button --width=390,1440
```

It takes one picture of each chosen state, screen, width and theme, and ends with:

```text
12 screenshots in /path/to/project/shots; 0 with findings (report.json)
```

A picture's name is `<id>--<state>[--<screen>]--<width>-<theme>.png`, with `/` of the id written as
`_`, such as `components_button--default--390-light.png`.

| Option                | Means                                              | Without it                 |
| --------------------- | -------------------------------------------------- | -------------------------- |
| `--state=a,b`         | These states. An entry that lacks them is left out | Every state                |
| `--screen=a,b`        | These screens of a prototype                       | Every screen               |
| `--option=name=value` | An option's value. Repeat it for another option    | The entry's initial values |
| `--width=390,1440`    | These widths, each from 240 to 2560                | The widths of the list     |
| `--theme=dark`        | `light`, `dark`, or `light,dark`                   | Both                       |
| `--out=folder`        | Where the pictures go                              | `shots`                    |

`--option` is repeated, and the others take commas. A state that sets an option wins over it. A name
or value that no chosen entry has ends the command with code 2, and nothing is drawn.

**Findings.** Each picture with something wrong gets a line, and `report.json` holds one row for
every picture.

| The line says                              | What it is, and what to do                                                                               |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `did not draw: <reason>`                   | The page failed, as in [`check`](#check). The exit code is 1                                             |
| `210 px of sideways overflow`              | The page is wider than the window. Make it fit that width                                                |
| `small targets too close: #first, #second` | Targets under 24×24 with too little room. Make them larger, or move them apart                           |
| `button-name (critical): button`           | An accessibility rule of [axe-core](https://dequeuniversity.com/rules/axe) that the named elements break |
| `error: <text>`                            | The page wrote a console error, or a file did not load                                                   |

Findings other than `did not draw` leave the exit code 0, so read the lines. Rules about a whole
page, such as a missing heading, are reported for a page and a prototype, not for a component or a
foundation.

A row of `report.json`:

| Field            | Holds                                                                  |
| ---------------- | ---------------------------------------------------------------------- |
| `id`, `state`    | The entry and the state                                                |
| `screen`         | The screen, `""` for an entry with none                                |
| `width`, `theme` | The width in pixels, and `light` or `dark`                             |
| `screenshot`     | The picture's file name, `""` if the page hung and none could be taken |
| `failure`        | Why the entry did not draw or stopped answering, or `null`             |
| `overflow`       | Pixels that the page is wider than the window                          |
| `targets`        | Selectors of the targets that break the target size rule               |
| `accessibility`  | One string for each other rule: `<rule> (<impact>): <selectors>`       |
| `errors`         | The page's errors and console errors, in full                          |

## compare

`compare` shows how far a page of your running project is from an entry. Your project must be
running, and `<url>` must answer with the page to compare.

To try it, serve the example in the background, as in [serve](#serve), and compare an entry with its
own page:

```bash
node <tool>/kit/cli.mjs compare <tool>/examples/basic components/button "http://127.0.0.1:4400/button.html?entry=components/button" --width=390 --theme=light
```

```text
components/button default 390 light: 0% of points differ
  /path/to/project/compared/components_button--default--390-light--{entry,page,difference}.png
```

The second line names three files: the entry, the running page, and the entry with the differing
points in red. Open them: a share alone does not say what differs. The exit code is 0 whatever the
share, 1 if the entry did not draw, and 2 if the address does not answer, answers 400 or more, leads
to another path, or the session cannot be read.

It takes `--state=`, `--screen=`, `--option=`, `--width=`, `--theme=`, `--out=` as `shoot` does, but
one state and one screen, the first ones unless named. Pictures go to `compared`.

**What the running page gets** from `compare` is a window of the same width and color scheme. It
gets no state, option or stored setting. If your project keeps its theme elsewhere:

- in the address, such as `?theme=dark`: put it in `<url>`, and pass the same `--theme=dark`;
- in the browser's storage or a cookie, or behind a sign-in: pass `--session=session.json`.

A session file is a Playwright storage state. Keep it out of Git, since it can hold secrets.

`compare` rewrites the session file after each view, with what the browser then holds. A sign-in
that works only once, such as a rotating refresh token, so lasts from one view and one run to the
next.

A page that ends at another path than `<url>`, such as a sign-in page, is not compared: the command
ends with 2. A trailing slash makes no difference. Give the address that the page ends on.

```json
{
  "cookies": [],
  "origins": [
    { "origin": "http://127.0.0.1:3000", "localStorage": [{ "name": "theme", "value": "dark" }] }
  ]
}
```

## serve

```bash
node <tool>/kit/cli.mjs serve <tool>/examples/basic
```

```text
Design playground: http://127.0.0.1:4400/ (/path/to/tool/examples/basic)
```

It runs until stopped. To run it in the background and stop it, see
[step 4 of install.md](install.md#step-4-serve-it). It reads the folder on each request, so a change
shows after a reload.

| Option        | Means                                  | Without it                 |
| ------------- | -------------------------------------- | -------------------------- |
| `--port=4401` | The port; `0` takes a free one         | `4400`                     |
| `--host=...`  | Who may connect; `0.0.0.0` is everyone | `127.0.0.1`: this computer |

If the folder has no `manifest.json` yet, or the list has a wrong entry, it says so once and serves
all the same.

## Failures

| Message                                           | Code | What to do                                                               |
| ------------------------------------------------- | ---- | ------------------------------------------------------------------------ |
| `There is no manifest.json in <folder> yet.`      | 2    | Name the right folder, or build it first                                 |
| `<folder>/manifest.json: ...` about JSON          | 1    | Fix the JSON                                                             |
| `<id>: <field>: <what is wrong>`                  | 1    | Fix that field, as in the [contract](../kit/CONTRACT.md)                 |
| `No entry has the id “x”.`                        | 2    | Take an id that `list` prints                                            |
| `No chosen entry has the state “x”.`              | 2    | Take a name that `list <folder> <id>` prints; so for screens and options |
| `Port 4400 is taken. Choose another with --port.` | 2    | Add `--port=4401`                                                        |
| `Chromium did not start: ...`                     | 2    | Run the command that the message prints                                  |
| `The address does not answer: ...`                | 2    | Start your project, and check the address                                |
| `The address answers 404: ...`                    | 2    | Give the address of a page that exists                                   |
| `The session cannot be read: ...`                 | 2    | Name a file that holds a storage state, as JSON                          |
| `The address ... led to ...`                      | 2    | Sign in again, or give the address that the page ends on                 |
