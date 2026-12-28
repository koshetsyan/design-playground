#!/usr/bin/env node
// The one command of the tool: design-playground <command> <folder>. It ends with 0 when done, 1
// when the entries are at fault, and 2 when the command is.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { formatProblem, readEntries } from "./browser/entries.js";
import { startServer } from "./server.mjs";

const USAGE = `Usage:
  design-playground serve <folder> [--port=4400] [--host=127.0.0.1]
  design-playground list <folder> [id]`;

/** An end of the command that has a message for the reader and its own exit code. */
class Stop extends Error {
  constructor(exitCode, message) {
    super(message);
    this.exitCode = exitCode;
  }
}

async function readList(folder) {
  const file = path.join(folder, "manifest.json");
  let text;

  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
    throw new Stop(2, `There is no manifest.json in ${folder} yet.`);
  }

  try {
    return readEntries(JSON.parse(text));
  } catch (error) {
    throw new Stop(1, `${file}: ${error.message}`);
  }
}

function printProblems(problems) {
  for (const problem of problems) console.error(formatProblem(problem));
}

function readPort(text) {
  if (!/^\d+$/.test(text) || Number(text) > 65_535) {
    throw new Stop(2, `--port takes a number from 0 to 65535, not “${text}”.`);
  }

  return Number(text);
}

async function serve([folder], { port, host }) {
  const server = await startServer({ folder, port: readPort(port), host });

  console.log(`Design playground: ${server.address} (${path.resolve(folder)})`);

  // What is wrong with the list is said once. The server serves the folder all the same.
  try {
    printProblems((await readList(folder)).problems);
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    console.error(error.message);
  }
}

async function list([folder, id]) {
  const { entries, problems } = await readList(folder);

  printProblems(problems);
  if (problems.length > 0) process.exitCode = 1;

  if (id === undefined) {
    for (const entry of entries) {
      const count = entry.states.length === 1 ? "1 state" : `${entry.states.length} states`;

      console.log([entry.id, entry.title, count].join("\t"));
    }

    return;
  }

  const entry = entries.find((candidate) => candidate.id === id);

  if (entry) console.log(JSON.stringify(entry, null, 2));
  // A wrong entry is left out, and its problem, printed above, says why.
  else if (!problems.some((problem) => problem.id === id)) throw new Stop(2, `No entry has the id “${id}”.`);
}

const COMMANDS = {
  serve: {
    run: serve,
    operands: 1,
    options: { port: { type: "string", default: "4400" }, host: { type: "string", default: "127.0.0.1" } },
  },
  list: { run: list, operands: 2, options: {} },
};

async function main([name = "", ...rest]) {
  if (!Object.hasOwn(COMMANDS, name)) throw new Stop(2, name ? `Unknown command “${name}”.\n${USAGE}` : USAGE);

  const command = COMMANDS[name];
  const { values, positionals } = parseArgs({ args: rest, options: command.options, allowPositionals: true });

  if (positionals.length === 0 || positionals.length > command.operands) throw new Stop(2, USAGE);
  await command.run(positionals, values);
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = error.exitCode ?? 2;
}
