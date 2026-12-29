# Instructions for agents

This repository is a design playground: a small web app that shows a project's foundations,
components, pages and prototypes over made-up data, and commands that list, photograph, check and
compare them. You install it into another project; that project's folder holds the entries.

## Use it in a project

| To                                                     | Read                                 |
| ------------------------------------------------------ | ------------------------------------ |
| Install, serve, update or remove it, also with Docker  | [docs/install.md](docs/install.md)   |
| Add a component, a foundation, a page or a prototype   | [docs/entries.md](docs/entries.md)   |
| List, check, take screenshots, compare                 | [docs/commands.md](docs/commands.md) |
| See every field of `manifest.json` and every page rule | [kit/CONTRACT.md](kit/CONTRACT.md)   |

For a project that does not have it yet, follow `docs/install.md` from the top, then
`docs/entries.md`. If you clone this repository to read them, clone it beside the project, into
`../design-playground`: the install can use that clone. These documents are all you need: you do not
have to read the tool's code.

It is not on the npm registry. Another package has its name there, so never install or run it by
name from the registry.

## Change the tool

The tool is plain JavaScript modules with no build. `kit/` holds the server and the commands,
`kit/browser/` what the browser runs, `examples/basic/` a folder that keeps the contract, and
`tests/` the tests.

It needs Node.js 24 or newer and the pnpm version that `package.json` names.

```bash
pnpm install
pnpm exec playwright install --with-deps chromium firefox webkit
```

Before you finish a change, all three pass:

```bash
pnpm format:check
pnpm test:unit
pnpm test:browser
```

- A change of behavior changes the document that states it, in the same change.
- `examples/basic` keeps the contract.
