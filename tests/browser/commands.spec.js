// The commands for agents, run as they are from a shell. They draw with Chromium, whatever browser
// runs the tests.
import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { EXAMPLE } from "../support/folder.mjs";
import { expect, test } from "../support/playground.js";

const CLI = fileURLToPath(new URL("../../kit/cli.mjs", import.meta.url));
const FAILING = fileURLToPath(new URL("../fixtures/failing", import.meta.url));

test.skip(({ browserName }) => browserName !== "chromium", "The commands draw with Chromium alone.");

const run = (args, env = {}) =>
  new Promise((resolve) => {
    execFile(process.execPath, [CLI, ...args], { env: { ...process.env, ...env } }, (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, lines: stdout.split("\n").filter(Boolean), stderr });
    });
  });

const makePage = (body, script = "preview();") => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Fixture</title>
<body style="margin: 0">
${body}
<script type="module">
  import { preview } from "./kit/frame.js";
  ${script}
</script>
`;

const makeEntry = (id, frame, fields) => ({
  id,
  kind: "component",
  title: id,
  about: "Made up for a test.",
  frame,
  states: [{ id: "default", title: "Default" }],
  ...fields,
});

const listPictures = async (folder) => (await readdir(folder)).filter((name) => name.endsWith(".png")).sort();
const readReport = async (folder) => JSON.parse(await readFile(path.join(folder, "report.json"), "utf8"));

// Its height is in the header of a PNG file.
const readHeight = async (file) => (await readFile(file)).readUInt32BE(20);

test("shoot names a picture by entry, state, screen, width and theme, and takes what is asked for", async ({
  makeFiles,
}) => {
  const out = await makeFiles({});
  const asked = ["--state=invited", "--screen=details,plan", "--width=390,1440", `--out=${out}`];
  const { code, lines } = await run(["shoot", EXAMPLE, ...asked]);
  // No other entry of the example has this state.
  const names = ["details", "plan"].flatMap((screen) =>
    ["1440-dark", "1440-light", "390-dark", "390-light"].map(
      (size) => `prototypes_sign-up--invited--${screen}--${size}.png`,
    ),
  );

  expect(code).toBe(0);
  expect(lines).toEqual([`8 screenshots in ${out}; 0 with findings (report.json)`]);
  expect(await listPictures(out)).toEqual(names);
  expect((await readReport(out))[0]).toEqual({
    id: "prototypes/sign-up",
    state: "invited",
    screen: "details",
    width: 390,
    theme: "light",
    screenshot: "prototypes_sign-up--invited--details--390-light.png",
    failure: null,
    overflow: 0,
    targets: [],
    accessibility: [],
    errors: [],
  });

  // With no width asked for, the list's widths are taken. An entry with no screens names none.
  const sketch = await makeFiles({});

  await run(["shoot", EXAMPLE, "prototypes/sketch", "--theme=dark", `--out=${sketch}`]);
  expect(await listPictures(sketch)).toEqual(
    [1024, 1440, 320, 390, 768].map((width) => `prototypes_sketch--default--${width}-dark.png`),
  );
});

test("shoot reports each kind of finding, and nothing where the rules are kept", async ({ makeFiles }) => {
  const small = (id, style = "") =>
    `<button id="${id}" aria-label="${id}" style="width: 16px; height: 16px; padding: 0; ${style}"></button>`;
  const folder = await makeFiles({
    "manifest.json": {
      entries: [
        makeEntry("components/wide", "wide.html", {
          controls: { wide: { kind: "boolean", initial: false, about: "Wider than a phone." } },
        }),
        makeEntry("components/close", "close.html"),
        makeEntry("components/apart", "apart.html"),
        makeEntry("components/nameless", "nameless.html"),
        makeEntry("components/noisy", "noisy.html"),
        makeEntry("pages/bare", "bare.html", { kind: "page" }),
      ],
    },
    "wide.html": makePage(
      `<div style="height: 8px"></div>`,
      `preview(({ values }) => (document.querySelector("div").style.width = values.wide ? "600px" : "auto"));`,
    ),
    "close.html": makePage(`<div style="display: flex">${small("first")}${small("second")}</div>`),
    // Small, and each with room for a circle of 24 points around it.
    "apart.html": makePage(`<div style="display: flex">${small("one", "margin-right: 24px")}${small("two")}</div>`),
    "nameless.html": makePage(`<button style="width: 40px; height: 40px"></button>`),
    "noisy.html": makePage("<p>Orders</p>", `preview(() => console.error("Data did not come."));`),
    "bare.html": makePage("<p>No heading and no main part.</p>"),
  });
  const out = await makeFiles({});
  const asked = ["--option=wide=true", "--width=390", "--theme=light", `--out=${out}`];
  const { code, lines } = await run(["shoot", folder, ...asked]);

  expect(code).toBe(0);
  expect(lines).toEqual([
    "components_wide--default--390-light: 210 px of sideways overflow",
    "components_close--default--390-light: small targets too close: #first, #second",
    "components_nameless--default--390-light: button-name (critical): button",
    "components_noisy--default--390-light: error: Data did not come",
    "pages_bare--default--390-light: landmark-one-main (moderate): html; page-has-heading-one (moderate): html; " +
      "region (moderate): p",
    `6 screenshots in ${out}; 5 with findings (report.json)`,
  ]);

  const [wide, close, apart, nameless, noisy] = await readReport(out);

  expect(wide.overflow).toBe(210);
  expect(close.targets).toEqual(["#first", "#second"]);
  expect(apart).toMatchObject({ overflow: 0, targets: [], accessibility: [], errors: [] });
  expect(nameless.accessibility).toEqual(["button-name (critical): button"]);
  expect(noisy.errors).toEqual(["Data did not come."]);
});

test("shoot ends with 1 for a view that does not draw, and keeps what picture it got", async ({ makeFiles }) => {
  test.setTimeout(90_000);

  const folder = await makeFiles({
    "manifest.json": {
      entries: [makeEntry("components/throws", "throws.html"), makeEntry("components/hangs", "hangs.html")],
    },
    "throws.html": makePage("", `preview(() => { throw new Error("Broken on purpose."); });`),
    "hangs.html": makePage("<p>Never done</p>", "preview(() => { for (;;) {} });"),
  });
  const out = await makeFiles({});
  const { code, lines } = await run(["shoot", folder, "--width=390", "--theme=light", `--out=${out}`]);

  expect(code).toBe(1);
  expect(lines).toEqual([
    "components_throws--default--390-light: did not draw: Broken on purpose",
    "components_hangs--default--390-light: did not draw: It did not say it was ready within 15 seconds",
    `1 screenshot in ${out}; 2 with findings (report.json)`,
  ]);
  expect((await readReport(out)).map((row) => row.screenshot)).toEqual([
    "components_throws--default--390-light.png",
    "",
  ]);
});

test("shoot fails a view whose page freezes after it is drawn, and takes the others", async ({ makeFiles }) => {
  test.setTimeout(120_000);

  const folder = await makeFiles({
    "manifest.json": {
      entries: [
        makeEntry("a/checked", "checked.html"),
        makeEntry("b/taken", "taken.html"),
        makeEntry("c/calm", "calm.html"),
      ],
    },
    "checked.html": makePage("", "preview(() => { setTimeout(() => { for (;;) {} }, 100); });"),
    // The picture is what makes the window as tall as the page.
    "taken.html": makePage(
      '<div style="height: 3000px"></div>',
      'preview(() => { addEventListener("resize", () => { for (;;) {} }); });',
    ),
    "calm.html": makePage("<p>Calm</p>"),
  });
  const out = await makeFiles({});
  const { code } = await run(["shoot", folder, "--width=390", "--theme=light", `--out=${out}`]);
  const [checked, taken, calm] = await readReport(out);

  expect(code).toBe(1);
  expect(checked.failure).toBe("It stopped answering within 15 seconds.");
  expect(taken).toMatchObject({ failure: "Its picture was not taken within 15 seconds.", screenshot: "" });
  expect(calm).toMatchObject({ failure: null, screenshot: "c_calm--default--390-light.png" });
  expect(await listPictures(out)).toEqual(["c_calm--default--390-light.png"]);
});

test("check ends when pages freeze as soon as they are drawn", async ({ makeFiles }) => {
  test.setTimeout(150_000);

  // Which step of the command a page freezes in depends on the moment, so several moments are tried.
  const delays = [0, 1, 2, 3].flatMap((delay) => [`${delay}a`, `${delay}b`, `${delay}c`]);
  const files = delays.map((name) => [
    `${name}.html`,
    makePage("<p>Drawn</p>", `preview(() => { setTimeout(() => { for (;;) {} }, ${parseInt(name, 10)}); });`),
  ]);
  const folder = await makeFiles({
    "manifest.json": { entries: delays.map((name) => makeEntry(`components/${name}`, `${name}.html`)) },
    ...Object.fromEntries(files),
  });
  const { code, lines } = await run(["check", folder]);

  expect(code).toBe(1);
  expect(lines.at(-1)).toBe("12 views drawn, 12 failed.");
});

test("check draws every state and screen of every entry", async () => {
  expect(await run(["check", EXAMPLE])).toEqual({ code: 0, lines: ["16 views drawn, 0 failed."], stderr: "" });
});

test("check names the entry, the state, the screen and the reason of each view that fails", async ({ makeFiles }) => {
  test.setTimeout(90_000);

  const folder = await makeFiles({
    "manifest.json": {
      entries: [
        makeEntry("components/throws", "throws.html", {
          states: [
            { id: "default", title: "Right" },
            { id: "bad", title: "Wrong" },
          ],
        }),
        makeEntry("components/missing", "gone.html"),
        makeEntry("components/import", "import.html"),
        makeEntry("components/silent", "silent.html"),
        makeEntry("components/noisy", "noisy.html"),
        makeEntry("prototypes/steps", "steps.html", {
          kind: "prototype",
          screens: ["one", "two"],
          states: [
            { id: "full", title: "Full" },
            { id: "empty", title: "Empty" },
          ],
        }),
      ],
    },
    "throws.html": makePage(
      "",
      `preview(({ state }) => { if (state === "bad") throw new Error("Broken.\\nMore."); });`,
    ),
    "import.html": makePage("", `import "./nowhere.js";\n  preview();`),
    "silent.html": "<!doctype html><title>Says nothing</title>",
    "noisy.html": makePage("", `preview(() => console.error("Data did not come."));`),
    "steps.html": makePage(
      "",
      `preview(({ state, screen }) => { if (state === "empty" && screen === "two") throw new Error("Nothing."); });`,
    ),
  });
  const { code, lines } = await run(["check", folder]);
  const notReady = "It did not say it was ready within 15 seconds";
  const notFound = "Failed to load resource: the server responded with a status of 404 (Not Found)";

  expect(code).toBe(1);
  expect(lines).toEqual([
    "FAILED components/throws bad: Broken",
    `FAILED components/missing default: No such file: /gone.html; ${notFound} (/gone.html)`,
    `FAILED components/import default: ${notReady}; ${notFound} (/nowhere.js)`,
    `FAILED components/silent default: ${notReady}`,
    "FAILED components/noisy default: Data did not come",
    "FAILED prototypes/steps empty two: Nothing",
    "10 views drawn, 6 failed.",
  ]);
});

test("a problem of the list ends check and shoot with 1, and the right entries are drawn", async ({ makeFiles }) => {
  const folder = await makeFiles({
    "manifest.json": {
      entries: [makeEntry("components/right", "page.html"), makeEntry("components/wrong", "page.html", { about: "" })],
    },
    "page.html": makePage("<p>Fine</p>"),
  });
  const out = await makeFiles({});
  const problem = "components/wrong: about: must be a non-empty string\n";

  expect(await run(["check", folder])).toEqual({
    code: 1,
    lines: ["1 view drawn, 0 failed. The list has 1 problem, named above."],
    stderr: problem,
  });
  expect(await run(["shoot", folder, "--width=390", `--out=${out}`])).toEqual({
    code: 1,
    lines: [`2 screenshots in ${out}; 0 with findings (report.json)`],
    stderr: problem,
  });
});

test("compare finds no difference between an entry and itself", async ({ baseURL, makeFiles }) => {
  const out = await makeFiles({});
  const address = `${baseURL}button.html?entry=components/button`;
  const asked = ["--width=390,1440", "--theme=light", `--out=${out}`];
  const { code, lines } = await run(["compare", EXAMPLE, "components/button", address, ...asked]);
  const start = (width) => `${out}/components_button--default--${width}-light`;

  expect(code).toBe(0);
  expect(lines).toEqual([
    "components/button default 390 light: 0% of points differ",
    `  ${start(390)}--{entry,page,difference}.png`,
    "components/button default 1440 light: 0% of points differ",
    `  ${start(1440)}--{entry,page,difference}.png`,
  ]);
  expect(await listPictures(out)).toHaveLength(6);
});

test("compare finds what a changed page shows differently, or shows alone", async ({
  baseURL,
  makeFiles,
  serveFiles,
}) => {
  const out = await makeFiles({});
  const compare = (address) =>
    run(["compare", EXAMPLE, "components/button", address, "--width=390", "--theme=light", `--out=${out}`]);
  const changed = await compare(`${baseURL}button.html?entry=components/button&c.label=Save+all`);

  expect(changed.code).toBe(0);
  expect(changed.lines[0]).toMatch(/: \d\.\d% of points differ$/);

  // A page twice as tall has points that the entry's picture does not.
  const taller = await serveFiles({ "tall.html": `<!doctype html><body style="margin: 0; height: 1688px">` });
  const result = await compare(`${taller}tall.html`);
  const share = Number(result.lines[0].match(/([\d.]+)% of points differ/)[1]);

  expect(share).toBeGreaterThan(50);
  expect(await readHeight(`${out}/components_button--default--390-light--difference.png`)).toBe(1688);
});

test("compare reaches a page behind a sign-in with a saved session", async ({ makeFiles, serveFiles }) => {
  const folder = await makeFiles({
    "manifest.json": { entries: [makeEntry("components/greeting", "greeting.html")] },
    "greeting.html": makePage("<p>Hello, Sam</p>"),
  });
  const project = await serveFiles({
    "home.html": `<!doctype html><body style="margin: 0"><p></p><script>
      document.querySelector("p").textContent = "Hello, " + (localStorage.getItem("name") ?? "stranger");
    </script>`,
  });
  const origin = new URL(project).origin;
  const session = { cookies: [], origins: [{ origin, localStorage: [{ name: "name", value: "Sam" }] }] };
  const out = await makeFiles({ "session.json": session });
  const asked = [`${project}home.html`, "--width=390", "--theme=light", `--out=${out}`];
  const compare = async (...more) =>
    (await run(["compare", folder, "components/greeting", ...asked, ...more])).lines[0];

  expect(await compare()).not.toContain(" 0% ");
  expect(await compare(`--session=${out}/session.json`)).toContain(" 0% of points differ");
});

// A project whose sign-in cookie works once and is replaced, as a rotating refresh token is.
async function serveRotatingSignIn() {
  let token = 0;
  const server = createServer((request, response) => {
    if (request.url === "/sign-in") return response.end("<!doctype html><title>Sign in</title><p>Sign in</p>");

    if (request.headers.cookie !== `token=${token}`) {
      response.writeHead(302, { location: "/sign-in" });

      return response.end();
    }

    token += 1;
    response.writeHead(200, { "content-type": "text/html", "set-cookie": `token=${token}; Path=/` });

    return response.end(`<!doctype html><body style="margin: 0"><p>Hello, Sam</p>`);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  const address = `http://127.0.0.1:${server.address().port}/`;
  const cookie = { name: "token", value: "0", domain: "127.0.0.1", path: "/", expires: -1 };
  const flags = { httpOnly: false, secure: false, sameSite: "Lax" };

  return { address, session: { cookies: [{ ...cookie, ...flags }], origins: [] }, close: () => server.close() };
}

test("compare stays signed in from one view to the next, and from one run to the next", async ({ makeFiles }) => {
  const project = await serveRotatingSignIn();
  const out = await makeFiles({ "session.json": project.session });
  const compare = () =>
    run([
      "compare",
      EXAMPLE,
      "components/button",
      `${project.address}home`,
      "--width=390,1440",
      `--session=${out}/session.json`,
      `--out=${out}`,
    ]);

  // Four views, then four more: a session used twice would end on the sign-in page.
  expect((await compare()).code).toBe(0);
  expect((await compare()).code).toBe(0);
  project.close();
});

test("compare refuses a page that led somewhere else, and keeps the session file", async ({ makeFiles }) => {
  const project = await serveRotatingSignIn();
  const stale = { cookies: [{ ...project.session.cookies[0], value: "stale" }], origins: [] };
  const out = await makeFiles({ "session.json": stale });
  const session = `--session=${out}/session.json`;
  const result = await run([
    "compare",
    EXAMPLE,
    "components/button",
    `${project.address}home`,
    session,
    `--out=${out}`,
  ]);

  expect(result.code).toBe(2);
  expect(result.stderr).toMatch(/led to http:\/\/127\.0\.0\.1:\d+\/sign-in/);
  expect(await listPictures(out)).toEqual([]);
  expect(JSON.parse(await readFile(`${out}/session.json`, "utf8"))).toEqual(stale);
  project.close();
});

test("compare refuses an address that does not answer, and a session that cannot be read", async ({
  baseURL,
  makeFiles,
}) => {
  const closed = createServer();

  await new Promise((resolve) => closed.listen(0, "127.0.0.1", resolve));

  const { port } = closed.address();

  await new Promise((resolve) => closed.close(resolve));

  const out = await makeFiles({ "bad.json": "not JSON" });
  const refused = [
    [`http://127.0.0.1:${port}/`, [], /does not answer: http:\/\/127\.0\.0\.1:\d+\/ \(net::ERR_CONNECTION_REFUSED\)/],
    [`${baseURL}gone`, [], /The address answers 404: http:\/\/127\.0\.0\.1:\d+\/gone\./],
    [baseURL, [`--session=${out}/none.json`], /The session cannot be read: .*ENOENT/],
    [baseURL, [`--session=${out}/bad.json`], /The session cannot be read: .*not valid JSON/],
  ];

  for (const [address, more, reason] of refused) {
    const result = await run(["compare", EXAMPLE, "components/button", address, `--out=${out}`, ...more]);

    expect(result.code, String(reason)).toBe(2);
    expect(result.stderr).toMatch(reason);
  }

  expect(await listPictures(out)).toEqual([]);
});

test("compare ends with 1 for an entry that does not draw", async ({ baseURL, makeFiles }) => {
  const out = await makeFiles({});
  const asked = [baseURL, "--width=390", "--theme=light", `--out=${out}`];
  const { code, lines } = await run(["compare", FAILING, "components/throws", ...asked]);

  expect(code).toBe(1);
  expect(lines).toEqual(["components/throws default 390 light: did not draw: <b>Broken</b> on purpose"]);
});

test("with no browser installed, a command says how to install it", async ({ makeFiles }) => {
  const nothing = await makeFiles({});
  const { code, stderr } = await run(["check", EXAMPLE], { PLAYWRIGHT_BROWSERS_PATH: nothing });

  expect(code).toBe(2);
  expect(stderr).toMatch(/Chromium did not start: .*Executable doesn't exist/);
  expect(stderr).toMatch(/ {2}node ".*cli\.js" install chromium\n/);
  expect(stderr).toMatch(/ {2}node ".*cli\.js" install --with-deps chromium\n/);
});

test("a command that asks for what no entry has draws nothing and ends with 2", async ({ makeFiles }) => {
  const parent = await makeFiles({});
  const out = `--out=${parent}/pictures`;
  const button = ["compare", EXAMPLE, "components/button", "http://127.0.0.1/"];
  const wrong = [
    [["shoot", EXAMPLE, "components/gone"], /No entry has the id “components\/gone”/],
    [["check", EXAMPLE, "components/gone"], /No entry has the id “components\/gone”/],
    [["shoot", EXAMPLE, "--state=gone"], /No chosen entry has the state “gone”/],
    [["shoot", EXAMPLE, "components/button", "--screen=plan"], /No chosen entry has the screen “plan”/],
    [["shoot", EXAMPLE, "--option=gone=1"], /No chosen entry has the option “gone”/],
    [["shoot", EXAMPLE, "--option=variant=huge"], /“huge” is not a value of the option “variant”/],
    [["shoot", EXAMPLE, "--option=variant"], /--option takes name=value, not “variant”/],
    [["shoot", EXAMPLE, "--width=390,wide"], /--width takes whole numbers from 240 to 2560, not “wide”/],
    [["shoot", EXAMPLE, "--theme=blue"], /--theme takes light or dark, not “blue”/],
    [["shoot", EXAMPLE, "--base=x"], /Unknown option '--base'\.\nUsage:/],
    [[...button, "--state=gone"], /No chosen entry has the state “gone”/],
  ];

  for (const [args, reason] of wrong) {
    const result = await run([...args, ...(args[0] === "check" ? [] : [out])]);

    expect(result.code, args.join(" ")).toBe(2);
    expect(result.stderr, args.join(" ")).toMatch(reason);
  }

  expect(await readdir(parent)).toEqual([]);
});
