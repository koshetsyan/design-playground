import assert from "node:assert/strict";
import { rm, symlink } from "node:fs/promises";
import { request } from "node:http";
import { connect } from "node:net";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { startServer } from "../../kit/server.mjs";
import { makeFolder, writeFiles } from "../support/folder.mjs";

/** A request whose path is sent as written, since `fetch` would resolve its "..". */
function ask(address, target, method = "GET") {
  const { hostname, port } = new URL(address);

  return new Promise((resolve, reject) => {
    const sent = request({ hostname, port, path: target, method }, (response) => {
      let body = "";

      response.setEncoding("utf8");
      response.on("data", (chunk) => (body += chunk));
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body }));
    });

    sent.on("error", reject);
    sent.end();
  });
}

async function serve(context, folder) {
  const server = await startServer({ folder, port: 0 });

  context.after(server.close);

  return server;
}

const isOpen = (host, port) =>
  new Promise((resolve) => {
    const socket = connect({ host, port, timeout: 1000 });
    const end = (answer) => {
      socket.destroy();
      resolve(answer);
    };

    socket.on("connect", () => end(true));
    socket.on("error", () => end(false));
    socket.on("timeout", () => end(false));
  });

test("the workbench, a tool file, the list and a file of the folder come with their types", async (context) => {
  const folder = await makeFolder(context, {
    "manifest.json": '{ "entries": [] }',
    "pages/a page.html": "<p>A page</p>",
    "font.ttf": "font",
    "data.bin": "data",
  });
  const { address } = await serve(context, folder);
  const served = [
    ["/", "text/html; charset=utf-8", /<div id="menu">/],
    ["/?entry=components/button", "text/html; charset=utf-8", /<div id="menu">/],
    ["/kit/frame.js", "text/javascript; charset=utf-8", /export async function preview/],
    ["/manifest.json", "application/json; charset=utf-8", /^\{ "entries": \[\] \}$/],
    ["/pages/a%20page.html?theme=dark", "text/html; charset=utf-8", /^<p>A page<\/p>$/],
    ["/font.ttf", "font/ttf", /^font$/],
    ["/data.bin", "application/octet-stream", /^data$/],
  ];

  for (const [target, type, body] of served) {
    const answer = await ask(address, target);

    assert.equal(answer.status, 200, target);
    assert.equal(answer.headers["content-type"], type, target);
    assert.equal(answer.headers["cache-control"], "no-cache", target);
    assert.match(answer.body, body, target);
  }
});

test("nothing hidden, outside the folder or not a file is served", async (context) => {
  const outside = await makeFolder(context, { "secret.txt": "secret" });
  const folder = await makeFolder(context, {
    "page.html": "page",
    ".env": "secret",
    ".git/config": "secret",
    "sub/page.html": "page",
  });

  await symlink(path.join(outside, "secret.txt"), path.join(folder, "file-link.txt"));
  await symlink(outside, path.join(folder, "folder-link"));
  await symlink(path.join(folder, ".env"), path.join(folder, "env-link"));

  const { address } = await serve(context, folder);
  const refused = [
    "/missing.html",
    "/../page.html",
    `/../${path.basename(outside)}/secret.txt`,
    "/%2e%2e/page.html",
    "/sub%2f..%2f..%2fpage.html",
    "/kit/../server.mjs",
    "/kit/%2e%2e/cli.mjs",
    "/.env",
    "/.git/config",
    "/env-link",
    "/file-link.txt",
    "/folder-link/secret.txt",
    "/sub",
    "/sub/",
    "/page.html/",
    "/kit",
    "/page.html/more",
    "/%E0%A4%A",
    "/page%00.html",
    `/${"a".repeat(300)}`,
    "http://example.com/page.html",
  ];

  for (const target of refused) {
    const answer = await ask(address, target);

    assert.equal(answer.status, 404, target);
    assert.equal(answer.headers["content-type"], "text/html; charset=utf-8", target);
    assert.match(answer.body, /<html lang="en" data-preview-error="No such file: /, target);
  }
});

test("the name of a missing file is shown as text", async (context) => {
  const { address } = await serve(context, await makeFolder(context));
  const answer = await ask(address, "/%22%3E%3Cscript%3E.html");

  assert.equal(answer.status, 404);
  assert.match(answer.body, /No such file: \/&#34;&#62;&#60;script&#62;\.html\./);
  assert.doesNotMatch(answer.body, /<script>/);
});

test("the code colorer's files are served, and nothing above them", async (context) => {
  const { address } = await serve(context, await makeFolder(context));

  for (const target of ["/kit/highlight/index.js", "/kit/highlight/lang/css.js"]) {
    const answer = await ask(address, target);

    assert.equal(answer.status, 200, target);
    assert.equal(answer.headers["content-type"], "text/javascript; charset=utf-8", target);
    assert.match(answer.body, /export/, target);
  }

  for (const target of ["/kit/highlight/../package.json", "/kit/highlight/%2e%2e/package.json", "/kit/highlight"]) {
    assert.equal((await ask(address, target)).status, 404, target);
  }
});

test("only GET is answered", async (context) => {
  const { address } = await serve(context, await makeFolder(context, { "page.html": "page" }));

  for (const method of ["POST", "PUT", "DELETE", "HEAD"]) {
    const answer = await ask(address, "/page.html", method);

    assert.equal(answer.status, 405, method);
    assert.equal(answer.headers.allow, "GET", method);
  }
});

test("a folder that appears after the start, or is written again, is served", async (context) => {
  const folder = path.join(await makeFolder(context), "built");
  const { address } = await serve(context, folder);

  assert.equal((await ask(address, "/manifest.json")).status, 404);
  await writeFiles(folder, { "manifest.json": "first" });
  assert.equal((await ask(address, "/manifest.json")).body, "first");
  await rm(folder, { recursive: true });
  await writeFiles(folder, { "manifest.json": "second" });
  assert.equal((await ask(address, "/manifest.json")).body, "second");
});

test("a folder under a hidden folder is served", async (context) => {
  const folder = path.join(await makeFolder(context, { ".cache/site/page.html": "page" }), ".cache/site");
  const { address } = await serve(context, folder);

  assert.equal((await ask(address, "/page.html")).status, 200);
});

test("it listens to this computer alone, unless told otherwise", async (context) => {
  const { address } = await serve(context, await makeFolder(context));
  const { hostname, port } = new URL(address);
  const others = Object.values(networkInterfaces())
    .flat()
    .filter((network) => network.family === "IPv4" && !network.internal);

  assert.equal(hostname, "127.0.0.1");
  assert.equal(await isOpen("127.0.0.1", port), true);
  assert.equal(await isOpen("::1", port), false);
  for (const { address: other } of others) assert.equal(await isOpen(other, port), false, other);
});

test("a taken port is refused with its number and the option that changes it", async (context) => {
  const folder = await makeFolder(context);
  const { address } = await serve(context, folder);
  const port = Number(new URL(address).port);

  await assert.rejects(startServer({ folder, port }), {
    message: `Port ${port} is taken. Choose another with --port.`,
  });
});
