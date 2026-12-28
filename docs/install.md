# Install, update and remove

This document puts the playground into a project of any stack. At the end, the project has a folder
with one entry, and the playground checks it and shows it.

## What you need

1. Node.js 24 or newer. `node --version` prints `v24` or a higher number. With an older one, install
   a newer Node.js first. [Docker](#with-docker) alone can show a playground, but cannot check it or
   take pictures of it.
2. Git.
3. A network that reaches `github.com`, `codeload.github.com`, the npm registry and Playwright's
   download server.

Run every command from the project's root folder, unless a step says otherwise.

**Never install or run the playground by its name from the npm registry.** It is not published
there. Another package has the name `design-playground`, so `npm install design-playground` and
`npx design-playground` can fetch code that is not this tool.

## Step 1: get the commit to install

The repository has no release and no tag, so you install one commit.

```bash
git ls-remote https://github.com/koshetsyan/design-playground main
```

It prints one line: the commit id, 40 or 64 characters, then `refs/heads/main`. Put that id wherever
this document says `<commit>`. To install another branch, name it in place of `main`.

## Step 2: install

Does the project have a `package.json`? Use [A](#a-a-project-with-packagejson). If not, use
[B](#b-any-other-project).

### A. A project with `package.json`

With npm:

```bash
npm install --save-dev https://codeload.github.com/koshetsyan/design-playground/tar.gz/<commit>
```

It prints `added` and a number of packages.

With pnpm:

```bash
pnpm add -D https://codeload.github.com/koshetsyan/design-playground/tar.gz/<commit>
```

It lists `+ design-playground` under `devDependencies`. At the root of a pnpm workspace, use
`pnpm add -Dw`. With another package manager, use B.

From now on, **`<tool>` means `node_modules/design-playground`**.

### B. Any other project

The tool goes into a folder beside the project, not inside it.

```bash
git clone https://github.com/koshetsyan/design-playground ../design-playground
```

If `../design-playground` is already a clone of the repository, such as one that you made to read
this, do not clone again. Run `git -C ../design-playground fetch` in place of it.

```bash
git -C ../design-playground checkout --detach <commit>
```

It prints `HEAD is now at` and the commit.

```bash
npx --yes pnpm@12.30.1 -C ../design-playground install --prod --frozen-lockfile
```

Its last line starts with `Done`.

From now on, **`<tool>` means `../design-playground`**.

## Step 3: add a first entry

The playground shows one folder of your project. Name it `design`. If the project already has a
`design` folder, choose another name and use it in every command.

```bash
mkdir design
```

Write `design/manifest.json`, the list of entries:

```json
{
  "title": "My design system",
  "entries": [
    {
      "id": "components/hello",
      "kind": "component",
      "title": "Hello",
      "about": "A first entry, to see that the playground works.",
      "frame": "hello.html",
      "states": [{ "id": "default", "title": "Default" }]
    }
  ]
}
```

Write `design/hello.html`, the page of the entry:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Hello</title>
  </head>
  <body>
    <p data-preview-content>Hello from the playground.</p>
    <script type="module">
      import { preview } from "./kit/frame.js";

      preview();
    </script>
  </body>
</html>
```

`./kit/frame.js` is not a file of your folder: the tool serves it. Do not create a `kit` folder.

```bash
node <tool>/kit/cli.mjs check design
```

It prints `1 view drawn, 0 failed.`

If it prints `Chromium did not start`, the lines below that message hold the command that installs
it. Run that command, then `check` again. If it still does not start on Linux, run the second
command of the message, which installs system libraries too and needs administrator rights.

```bash
node <tool>/kit/cli.mjs list design
```

It prints the entry's id, title and number of states, divided by tabs:

```text
components/hello	Hello	1 state
```

## Step 4: serve it

To run the playground until you press Ctrl+C:

```bash
node <tool>/kit/cli.mjs serve design
```

It prints `Design playground: http://127.0.0.1:4400/` and the folder. A person opens that address in
a browser.

An agent or a script runs it in the background, and stops it later:

```bash
node <tool>/kit/cli.mjs serve design > playground.log 2>&1 &
echo $! > playground.pid
```

```bash
curl -sS --retry 10 --retry-connrefused http://127.0.0.1:4400/manifest.json
```

It prints your `manifest.json`. A `Failed to connect` line before that is normal: the first try can
come before the server is up. If it prints another list or a page of another program, read
`playground.log`: the port is taken. Leave the playground running for as long as someone looks at
it. To stop it:

```bash
kill "$(cat playground.pid)"
```

## Step 5: keep made files out of Git

Add these lines to the project's `.gitignore`:

```text
shots/
compared/
playground.log
playground.pid
```

The installation is done. Next, [add your own entries](entries.md), and delete the `hello` entry and
its page. All commands are in [commands.md](commands.md).

## With Docker

Docker can show a folder with nothing else installed. It serves only: `check`, `shoot` and `compare`
need Node.js on the computer. It needs a clone of the repository, the first command of
[B](#b-any-other-project).

```bash
docker build -t design-playground ../design-playground
```

```bash
docker run --rm -d --name design-playground -p 127.0.0.1:4400:4400 -v "$PWD/design:/entries:ro" design-playground
```

It prints the id of the container. `127.0.0.1:` in `-p` keeps the playground closed to other
computers. Without the `-v` option it shows the tool's example.

```bash
curl -sS --retry 10 --retry-all-errors http://127.0.0.1:4400/manifest.json
```

It prints your `manifest.json`. To stop it:

```bash
docker stop design-playground
```

## Update

1. Get the new commit, as in [step 1](#step-1-get-the-commit-to-install).
2. Install it:
   - **A**: run the install command of step 2 again, with the new commit.
   - **B**: run `git -C ../design-playground fetch`, then the last two commands of step 2 again,
     with the new commit.
   - **Docker**: run `docker build` again.
3. Check your entries:

```bash
node <tool>/kit/cli.mjs check design
```

It ends with `0 failed.` A field that the new version no longer takes is named, with its entry.

## Remove

1. Stop the playground if it runs.
2. Remove the tool:
   - **A**: `npm uninstall design-playground` or `pnpm remove design-playground`. Here the name is
     safe: these commands only remove.
   - **B**: `rm -rf ../design-playground`
   - **Docker**: `docker image rm design-playground`
3. Remove what it made:

```bash
rm -rf shots compared playground.log playground.pid
```

4. `design` holds your entries. To delete them too, run `rm -rf design`. With a framework, also
   uninstall what you added to build them.
5. Remove the lines of [step 5](#step-5-keep-made-files-out-of-git) from `.gitignore`, and delete
   the file if nothing else is in it.

`git status` then shows no file of the playground. Chromium stays in Playwright's cache, which other
projects may use.

## When something fails

| What you see                                      | What to do                                                             |
| ------------------------------------------------- | ---------------------------------------------------------------------- |
| `git clone` fails about a hash or object format   | Your Git is too old. Use the archive below in place of the clone       |
| `Port 4400 is taken. Choose another with --port.` | Add `--port=4401` to `serve`, and use that number in the address       |
| Docker: `port is already allocated`               | Use `-p 127.0.0.1:4401:4400`, and `4401` in the address                |
| `There is no manifest.json in <folder> yet.`      | Name the folder that holds `manifest.json`, from the project's root    |
| `Cannot find module` with `kit/cli.mjs`           | `<tool>` is wrong, or step 2 did not run from the project's root       |
| `Cannot find package`                             | The tool's packages are missing: run step 2 again                      |
| `Chromium did not start`                          | Run the command that the message prints, as in step 3                  |
| `FAILED ...` from `check`                         | An entry is at fault: see [entries.md](entries.md#when-an-entry-fails) |

The archive holds the same files as the clone. After it, run the last command of B. To update, do
both again with the new commit.

```bash
mkdir -p ../design-playground
curl -fsSL https://codeload.github.com/koshetsyan/design-playground/tar.gz/<commit> | tar -xz --strip-components=1 -C ../design-playground
```
