// Serves the workbench over one folder: its manifest.json and the pages the entries name. Nothing
// else is needed, so a design can be tried before there is an application.
//
//   node kit/server.mjs <folder> [--port=4400] [--host=127.0.0.1]
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { highlightCode, readWorkbenchFile } from "./serve.mjs";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

const kit = path.dirname(fileURLToPath(import.meta.url));
const flags = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((argument) => argument.startsWith("--"))
    .map((argument) => argument.slice(2).split("=")),
);
const folder = process.argv.slice(2).find((argument) => !argument.startsWith("--"));

if (!folder) throw new Error("Name the folder to serve: node kit/server.mjs <folder>");

const root = path.resolve(folder);
const notFound = () => new Response("Not found", { status: 404 });

async function readAsResponse(file) {
  try {
    const type = TYPES[path.extname(file)] ?? "application/octet-stream";

    return new Response(await readFile(file), { headers: { "Content-Type": type, "Cache-Control": "no-cache" } });
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "EISDIR") return notFound();
    throw error;
  }
}

// A malformed address names nothing.
function decode(pathname) {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

async function answer(address) {
  const pathname = decode(address.pathname);

  if (pathname === null) return notFound();

  if (pathname === "/") return readWorkbenchFile(kit, "index.html");
  if (pathname === "/kit/frame.js") return readAsResponse(path.join(kit, "frame.js"));
  if (pathname.startsWith("/kit/")) return readWorkbenchFile(kit, pathname.slice("/kit/".length));
  // Code is colored where Shiki is installed, and shows as plain text where it is not.
  if (pathname === "/highlight") return highlightCode(address.href).catch(notFound);

  // Everything else is a file of the folder: nothing above it, and nothing hidden in it.
  const file = path.join(root, pathname);
  const inside = path.relative(root, file);

  if (inside.startsWith("..") || inside.split(path.sep).some((part) => part.startsWith("."))) return notFound();

  return readAsResponse(file);
}

const server = createServer(async (request, response) => {
  let answered;

  try {
    answered = await answer(new URL(request.url, "http://localhost"));
  } catch (error) {
    console.error(error);
    answered = new Response("The preview server failed", { status: 500 });
  }

  response.writeHead(answered.status, Object.fromEntries(answered.headers));
  response.end(Buffer.from(await answered.arrayBuffer()));
});
const port = Number(flags.port ?? 4400);
// This computer only, unless asked: a container needs --host=0.0.0.0.
const host = flags.host ?? "127.0.0.1";

server.listen(port, host, () => console.log(`Design playground: http://localhost:${port} (${root})`));
