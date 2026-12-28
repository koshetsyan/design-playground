// Reads one of the workbench's own files, for a project's server to answer with.
import { readFile } from "node:fs/promises";
import path from "node:path";

const TYPES = {
  "index.html": "text/html; charset=utf-8",
  "styles.css": "text/css; charset=utf-8",
  "main.js": "text/javascript; charset=utf-8",
  "preview.js": "text/javascript; charset=utf-8",
  "pages.js": "text/javascript; charset=utf-8",
  "favicon.svg": "image/svg+xml",
};

// `base` is the path the workbench is served under, with no trailing slash.
export async function readWorkbenchFile(kitDirectory, name, base = "") {
  if (!Object.hasOwn(TYPES, name)) return new Response(null, { status: 404 });

  const body = await readFile(path.join(kitDirectory, "workbench", name));
  const content = name === "index.html" ? body.toString().replaceAll('="/kit/', `="${base}/kit/`) : body;

  return new Response(content, { headers: { "Content-Type": TYPES[name], "Cache-Control": "no-cache" } });
}

/**
 * The `code` of a request as markup carrying the colors of both themes, for a project that serves
 * `/highlight`. It needs `shiki`, which colors code with an editor's grammars and themes.
 */
export async function highlightCode(address) {
  const { codeToHtml } = await import("shiki");
  const html = await codeToHtml(new URL(address).searchParams.get("code") ?? "", {
    lang: "tsx",
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: false,
  });

  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
