// The documents are what an agent installs and uses the tool by, so what they point to has to exist.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const DOCUMENTS = [
  "README.md",
  "AGENTS.md",
  "kit/CONTRACT.md",
  ...(await readdir(path.join(ROOT, "docs"))).map((name) => `docs/${name}`),
];

// A link in Markdown that names no other site.
const LOCAL_LINK = /\]\((?![a-z]+:|#)([^)#\s]+)/g;
// A command as the documents write it: by the script's path, or by the tool's name in code.
const COMMAND = /(?:kit\/cli\.mjs |`design-playground )([a-z]+)/g;

const readAll = () =>
  Promise.all(DOCUMENTS.map(async (name) => ({ name, text: await readFile(path.join(ROOT, name), "utf8") })));
const matches = (text, pattern) => [...text.matchAll(pattern)].map((found) => found[1]);

test("every relative link of the documents leads to a file", async () => {
  const links = (await readAll()).flatMap(({ name, text }) =>
    matches(text, LOCAL_LINK).map((link) => ({ name, link })),
  );
  const broken = links.filter(({ name, link }) => !existsSync(path.join(ROOT, path.dirname(name), link)));

  assert.ok(links.length > 0);
  assert.deepEqual(broken, []);
});

test("every command that the documents run is a command of the tool", async () => {
  // With no command, it prints them all.
  const { stderr } = spawnSync(process.execPath, [path.join(ROOT, "kit/cli.mjs")], { encoding: "utf8" });
  const commands = matches(stderr, /design-playground ([a-z]+)/g);
  const used = new Set((await readAll()).flatMap(({ text }) => matches(text, COMMAND)));

  assert.deepEqual([...used].sort(), [...commands].sort());
});
