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
  design-playground list <folder> [id]
  design-playground shoot <folder> [id …] [--state=a,b] [--screen=a,b] [--option=name=value …]
                          [--width=390,1440] [--theme=light,dark] [--out=shots]
  design-playground check <folder> [id …]
  design-playground compare <folder> <id> <address> [--state=a] [--screen=a] [--option=name=value …]
                            [--width=390,1440] [--theme=light,dark] [--session=file] [--out=compared]
It ends with 0 when done, 1 when the entries are at fault, and 2 when the command is.`;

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
    // Some editors start a file with a byte order mark, which a browser skips and JSON.parse refuses.
    return readEntries(JSON.parse(text.replace(/^\uFEFF/, "")));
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

const readNames = (text) => text?.split(",");

function readWidths(text) {
  return readNames(text)?.map((width) => {
    if (!/^\d+$/.test(width) || Number(width) < 240 || Number(width) > 2560) {
      throw new Stop(2, `--width takes whole numbers from 240 to 2560, not “${width}”.`);
    }

    return Number(width);
  });
}

function readThemes(text) {
  return readNames(text)?.map((theme) => {
    if (theme !== "light" && theme !== "dark") throw new Stop(2, `--theme takes light or dark, not “${theme}”.`);

    return theme;
  });
}

// Each --option is one pair, since a value may hold a comma.
function readValues(pairs = []) {
  return Object.fromEntries(
    pairs.map((pair) => {
      const at = pair.indexOf("=");

      if (at < 1) throw new Stop(2, `--option takes name=value, not “${pair}”.`);

      return [pair.slice(0, at), pair.slice(at + 1)];
    }),
  );
}

async function serve([folder], { port, host }) {
  const server = await startServer({ folder, port: readPort(port), host });

  // As the first process of a container, Node does not end on these by itself.
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, server.close);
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

// A command's module loads when it runs, so that the others start without a browser's code.
async function shoot([folder, ...ids], { state, screen, option, width, theme, out }) {
  const settings = { states: readNames(state), screens: readNames(screen), values: readValues(option) };
  const sizes = { widths: readWidths(width), themes: readThemes(theme) };
  const list = await readList(folder);
  const { takeScreenshots } = await import("./shoot.mjs");

  printProblems(list.problems);
  process.exitCode = await takeScreenshots({ folder, list, ids, ...settings, ...sizes, out });
}

async function check([folder, ...ids]) {
  const list = await readList(folder);
  const { checkEntries } = await import("./check.mjs");

  printProblems(list.problems);
  process.exitCode = await checkEntries({ folder, list, ids });
}

async function compare([folder, id, address], { state, screen, option, width, theme, session, out }) {
  const settings = { state, screen, values: readValues(option), session, out };
  const sizes = { widths: readWidths(width), themes: readThemes(theme) };
  const list = await readList(folder);
  const { compareEntry } = await import("./compare.mjs");

  // Only the problem of this entry keeps it from being compared.
  printProblems(list.problems.filter((problem) => problem.id === id));
  process.exitCode = await compareEntry({ folder, list, id, address, ...settings, ...sizes });
}

const text = { type: "string" };
// The options of the commands that draw.
const VIEW_OPTIONS = { state: text, screen: text, option: { ...text, multiple: true }, width: text, theme: text };

// `operands` is the fewest and the most that a command takes.
const COMMANDS = {
  serve: {
    run: serve,
    operands: [1, 1],
    options: { port: { type: "string", default: "4400" }, host: { type: "string", default: "127.0.0.1" } },
  },
  list: { run: list, operands: [1, 2], options: {} },
  shoot: { run: shoot, operands: [1, Infinity], options: { ...VIEW_OPTIONS, out: { ...text, default: "shots" } } },
  check: { run: check, operands: [1, Infinity], options: {} },
  compare: {
    run: compare,
    operands: [3, 3],
    options: { ...VIEW_OPTIONS, session: text, out: { ...text, default: "compared" } },
  },
};

function readArguments(args, options) {
  try {
    return parseArgs({ args, options, allowPositionals: true });
  } catch (error) {
    // Its first sentence says what is wrong. The rest does not help here.
    throw new Stop(2, `${error.message.split(". ")[0]}.\n${USAGE}`);
  }
}

async function main([name = "", ...rest]) {
  if (!Object.hasOwn(COMMANDS, name)) throw new Stop(2, name ? `Unknown command “${name}”.\n${USAGE}` : USAGE);

  const command = COMMANDS[name];
  const { values, positionals } = readArguments(rest, command.options);

  const [fewest, most] = command.operands;

  if (positionals.length < fewest || positionals.length > most) throw new Stop(2, USAGE);
  await command.run(positionals, values);
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = error.exitCode ?? 2;
}
