import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createServer } from "node:http";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { EXAMPLE, makeFolder } from "../support/folder.mjs";

const CLI = fileURLToPath(new URL("../../kit/cli.mjs", import.meta.url));

const ENTRY = {
  id: "components/card",
  kind: "component",
  title: "Card",
  about: "Holds content.",
  frame: "card.html",
  states: [{ id: "default", title: "One card" }],
};

const run = (...args) =>
  new Promise((resolve) => {
    execFile(process.execPath, [CLI, ...args], (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, stdout, stderr });
    });
  });

/** A running `serve`, with a wait for a line of either of its streams. */
function startServe(context, ...args) {
  const child = spawn(process.execPath, [CLI, "serve", ...args]);
  let output = "";

  context.after(() => child.kill());
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));

  const wait = async (pattern) => {
    for (let attempt = 0; attempt < 500; attempt += 1) {
      const found = output.match(pattern);

      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error(`No ${pattern} in: ${output}`);
  };

  wait.child = child;

  return wait;
}

const ADDRESS = /Design playground: (http:\/\/127\.0\.0\.1:\d+\/) /;

test("list gives one line for each entry: id, title and number of states", async () => {
  const { code, stdout, stderr } = await run("list", EXAMPLE);

  assert.equal(code, 0);
  assert.deepEqual(stdout.split("\n"), [
    "components/button\tButton\t3 states",
    "pages/sign-in\tSign in\t2 states",
    "pages/orders\tOrders\t4 states",
    "prototypes/sign-up\tSign up\t2 states",
    "prototypes/sketch\tDashboard sketch\t1 state",
    "",
  ]);
  assert.equal(stderr, "");
});

test("list with an id gives that entry whole", async (context) => {
  const folder = await makeFolder(context, { "manifest.json": { entries: [ENTRY] } });
  const { code, stdout } = await run("list", folder, ENTRY.id);

  assert.equal(code, 0);
  assert.deepEqual(JSON.parse(stdout), ENTRY);
});

test("list names each problem, lists the right entries and ends with 1", async (context) => {
  const wrong = { ...ENTRY, id: "components/wrong", title: "" };
  const folder = await makeFolder(context, { "manifest.json": { themes: [], entries: [ENTRY, wrong] } });
  const problems = "themes: is not a field of the list\ncomponents/wrong: title: must be a non-empty string\n";

  assert.deepEqual(await run("list", folder), {
    code: 1,
    stdout: "components/card\tCard\t1 state\n",
    stderr: problems,
  });
  assert.deepEqual(await run("list", folder, "components/wrong"), { code: 1, stdout: "", stderr: problems });
});

test("a list that starts with a byte order mark is read, as the workbench reads it", async (context) => {
  const folder = await makeFolder(context, { "manifest.json": `\uFEFF${JSON.stringify({ entries: [ENTRY] })}` });

  assert.deepEqual(await run("list", folder), { code: 0, stdout: "components/card\tCard\t1 state\n", stderr: "" });
});

test("a list that is not JSON, or has no entries, ends with 1 and the reason", async (context) => {
  for (const [list, reason] of [
    ["{ entries", /manifest\.json: .*JSON/],
    ['{ "title": "Acme" }', /manifest\.json: The list has no array of entries\./],
  ]) {
    const folder = await makeFolder(context, { "manifest.json": list });
    const { code, stderr } = await run("list", folder);

    assert.equal(code, 1, list);
    assert.match(stderr, reason);
  }
});

test("a wrong command ends with 2 and says what is wrong", async (context) => {
  const empty = await makeFolder(context);
  const wrong = [
    [["list", EXAMPLE, "components/gone"], /No entry has the id “components\/gone”\./],
    [["list", empty], /There is no manifest\.json in .* yet\./],
    [["list", `${empty}/gone`], /There is no manifest\.json in .*gone yet\./],
    [["list", EXAMPLE, "--port=1"], /Unknown option '--port'/],
    [["list"], /Usage:/],
    [["list", EXAMPLE, "a", "b"], /Usage:/],
    [["serve", EXAMPLE, EXAMPLE], /Usage:/],
    [["serve", EXAMPLE, "--port=high"], /--port takes a number from 0 to 65535, not “high”\./],
    [["serve", EXAMPLE, "--port=65536"], /--port takes a number/],
    [["draw", EXAMPLE], /Unknown command “draw”\./],
    [[], /Usage:/],
  ];

  for (const [args, reason] of wrong) {
    const { code, stderr } = await run(...args);

    assert.equal(code, 2, args.join(" "));
    assert.match(stderr, reason, args.join(" "));
  }
});

test("serve prints its address and serves the folder", async (context) => {
  const wait = startServe(context, EXAMPLE, "--port=0");
  const [, address] = await wait(ADDRESS);
  const answer = await fetch(new URL("manifest.json", address));

  assert.equal(answer.status, 200);
});

test("serve ends with 0 when it is asked to stop", async (context) => {
  for (const signal of ["SIGTERM", "SIGINT"]) {
    const wait = startServe(context, EXAMPLE, "--port=0");

    await wait(ADDRESS);
    const ended = new Promise((resolve) => wait.child.once("exit", (code, killedBy) => resolve({ code, killedBy })));

    wait.child.kill(signal);
    assert.deepEqual(await ended, { code: 0, killedBy: null }, signal);
  }
});

test("serve says once what is wrong with the list, and still serves", async (context) => {
  const folder = await makeFolder(context, { "manifest.json": { entries: [{ ...ENTRY, about: "" }] } });
  const wait = startServe(context, folder, "--port=0");

  await wait(/components\/card: about: must be a non-empty string/);
  assert.equal((await fetch(new URL("manifest.json", (await wait(ADDRESS))[1]))).status, 200);
});

test("serve warns that a folder has no list yet", async (context) => {
  const wait = startServe(context, `${await makeFolder(context)}/built`, "--port=0");

  await wait(/There is no manifest\.json in .*built yet\./);
});

test("serve on a taken port ends with 2, the number and the option", async (context) => {
  const other = createServer();

  await new Promise((resolve) => other.listen(0, "127.0.0.1", resolve));
  context.after(() => other.close());

  const { port } = other.address();
  const { code, stderr } = await run("serve", EXAMPLE, `--port=${port}`);

  assert.equal(code, 2);
  assert.equal(stderr, `Port ${port} is taken. Choose another with --port.\n`);
});
