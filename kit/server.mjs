// The playground over one folder: the workbench, the folder's manifest.json and the pages that the
// entries name. It answers GET with files, and does nothing else.
import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

// What a browser gets from the tool itself, served under /kit/.
const TOOL_FILES = fileURLToPath(new URL("browser", import.meta.url));
// The code colorer, which the browser takes from its package as it is, under /kit/highlight/.
const COLORER_FILES = path.dirname(fileURLToPath(import.meta.resolve("sugar-high")));
const MISSING = ["ENOENT", "ENOTDIR", "EISDIR", "ELOOP", "ENAMETOOLONG"];

function makeResponse(status, type, body, headers = {}) {
  return new Response(body, { status, headers: { "Content-Type": type, "Cache-Control": "no-cache", ...headers } });
}

const escapeHtml = (text) => text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);

// A page that carries the error mark, so that a missing page fails with its reason like any other.
function makeErrorPage(status, reason) {
  const text = escapeHtml(reason);
  const body = `<!doctype html>
<html lang="en" data-preview-error="${text}">
<meta charset="utf-8">
<title>${status}</title>
<p>${text}</p>
`;

  return makeResponse(status, TYPES[".html"], body);
}

// A malformed address names nothing.
function decode(pathname) {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

const isHidden = (parts) => parts.some((part) => part.startsWith("."));

// Links are followed before the check, so that none leads out of the folder or to a hidden file.
async function findFile(directory, parts) {
  const root = await realpath(directory);
  const file = await realpath(path.join(root, ...parts));
  const inside = path.relative(root, file);

  return path.isAbsolute(inside) || isHidden(inside.split(path.sep)) ? null : file;
}

// The folder that a path is looked for in, and the rest of the path there.
function locate(folder, parts) {
  if (parts[0] !== "kit") return [folder, parts];
  if (parts[1] === "highlight") return [COLORER_FILES, parts.slice(2)];

  return [TOOL_FILES, parts.slice(1)];
}

async function answer(folder, target) {
  // The path is read as it was sent: an address parser would resolve its ".." before the check.
  const asked = decode(target.split("?")[0]);
  const notFound = () => makeErrorPage(404, `No such file: ${asked ?? target}.`);

  if (asked === null || !asked.startsWith("/") || asked.includes("\0")) return notFound();

  const parts = asked === "/" ? ["kit", "index.html"] : asked.slice(1).split("/");

  // An empty last part is a folder.
  if (isHidden(parts) || parts.at(-1) === "") return notFound();

  try {
    const file = await findFile(...locate(folder, parts));

    if (!file) return notFound();

    const type = TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";

    return makeResponse(200, type, await readFile(file));
  } catch (error) {
    if (MISSING.includes(error.code)) return notFound();
    throw error;
  }
}

async function respond(folder, request, response) {
  let answered;

  try {
    answered =
      request.method === "GET"
        ? await answer(folder, request.url)
        : makeResponse(405, "text/plain; charset=utf-8", "Only GET is answered.\n", { Allow: "GET" });
  } catch (error) {
    console.error(error);
    answered = makeErrorPage(500, "The playground's server failed.");
  }

  response.writeHead(answered.status, Object.fromEntries(answered.headers));
  response.end(Buffer.from(await answered.arrayBuffer()));
}

// An address that a browser on this computer can open.
function nameHost(host) {
  if (host === "0.0.0.0" || host === "::") return "localhost";

  return host.includes(":") ? `[${host}]` : host;
}

/**
 * Serves one folder. The folder is read on each request, so it may be built, or built again, while
 * the server runs. Port 0 takes a free one. It listens to this computer only, unless told otherwise.
 *
 * @returns {Promise<{ address: string, close: () => Promise<void> }>}
 */
export async function startServer({ folder, port, host = "127.0.0.1" }) {
  const root = path.resolve(folder);
  const server = createServer((request, response) => respond(root, request, response));

  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, resolve);
    });
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;
    throw new Error(`Port ${port} is taken. Choose another with --port.`, { cause: error });
  }

  return {
    address: `http://${nameHost(host)}:${server.address().port}/`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
