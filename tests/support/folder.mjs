// Folders to serve, made for one test and removed after it.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const EXAMPLE = fileURLToPath(new URL("../../examples/basic", import.meta.url));

/** Writes files by their paths in the folder. What is not a string is written as JSON. */
export async function writeFiles(folder, files) {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(folder, name);

    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, typeof content === "string" ? content : JSON.stringify(content));
  }
}

/** A new temporary folder holding the files, removed when the test `context` ends. */
export async function makeFolder(context, files = {}) {
  const folder = await mkdtemp(path.join(tmpdir(), "design-playground-"));

  context.after(() => rm(folder, { recursive: true, force: true }));
  await writeFiles(folder, files);

  return folder;
}
