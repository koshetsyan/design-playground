# Design playground

A small web app for seeing and testing a design system: every component with its states and options,
and whole pages over made-up data, at any screen width, light and dark. It shows a design system; it
is not one.

It works with a project of any stack. The project keeps a folder of plain files, a list of entries
and one page for each, and the tool serves it. Commands take screenshots and check every entry, so
that an AI agent can see what it builds.

## Put it into your project

Point your agent at this repository. It starts at [AGENTS.md](AGENTS.md), and these documents hold
every step:

- [docs/install.md](docs/install.md): install, serve, update and remove, also with Docker.
- [docs/entries.md](docs/entries.md): add a component, a page or a prototype.
- [docs/commands.md](docs/commands.md): list, check, take screenshots, compare.

## Try the example

It needs Node.js 24 or newer.

```bash
git clone https://github.com/koshetsyan/design-playground
cd design-playground
npx --yes pnpm@12.30.1 install
node kit/cli.mjs serve examples/basic
```

Open http://127.0.0.1:4400.

## License

[MIT](LICENSE)
