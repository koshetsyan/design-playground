import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";
// Screenshots and checks entries of a running preview. It knows the preview only through
// /manifest.json and the frame addresses, so it works against any application that serves them.
//
//   node shoot.mjs [id ...] [--state=a,b] [--width=390,1440] [--theme=light] [--out=dir] [--base=url]
//     [--option=open=true,size=sm]
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const flags = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((argument) => argument.startsWith("--") && argument.includes("="))
    .map((argument) => {
      const at = argument.indexOf("=");

      return [argument.slice(2, at), argument.slice(at + 1)];
    }),
);
const ids = process.argv.slice(2).filter((argument) => !argument.startsWith("--"));
const base = flags.base ?? "http://localhost:4400";
const out = path.resolve(flags.out ?? "shots");
const manifest = await (await fetch(`${base}/manifest.json`)).json();
const unknown = ids.filter((id) => !manifest.entries.some((entry) => entry.id === id));

if (unknown.length > 0) throw new Error(`No such entry: ${unknown.join(", ")}`);

// Options to draw every entry with, such as `open=true` for what floats above the page.
const options = (flags.option?.split(",") ?? []).map((pair) => `&c.${pair}`).join("");
const widths = flags.width ? flags.width.split(",").map(Number) : manifest.widths;
const themes = flags.theme ? flags.theme.split(",") : manifest.themes;
const browser = await chromium.launch();
const report = [];

for (const entry of manifest.entries.filter((candidate) => ids.length === 0 || ids.includes(candidate.id))) {
  const states = entry.states.filter((state) => !flags.state || flags.state.split(",").includes(state.id));

  for (const state of states) {
    for (const width of widths) {
      for (const theme of themes) {
        const context = await browser.newContext({
          viewport: { width, height: width < 700 ? 844 : 900 },
          hasTouch: width < 700,
          isMobile: width < 700,
          reducedMotion: "reduce",
        });
        const page = await context.newPage();
        const errors = [];

        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
        await page.goto(`${base}${entry.frame}?state=${state.id}&theme=${theme}${options}`, { waitUntil: "load" });
        // A dev server keeps a socket open, so "network idle" never comes. Wait for the frame to say
        // it has drawn, then for the fake data, which answers at once.
        // An entry that never draws is a finding, not a reason to stop the run.
        await page
          .waitForSelector("html[data-preview-ready]", { state: "attached", timeout: 60_000 })
          .catch(() => errors.push("the frame never set data-preview-ready"));
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(1200);

        const name = `${entry.id.replace("/", "-")}--${state.id}--${width}-${theme}.png`;

        await mkdir(out, { recursive: true });
        await page.screenshot({ path: path.join(out, name), fullPage: true });

        const layout = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          smallTargets: [...document.querySelectorAll("button,a[href],input,select,textarea,[role=tab]")]
            .filter(
              (element) => element.checkVisibility({ visibilityProperty: true }) && !element.closest("nextjs-portal"),
            )
            .map((element) => ({ element, box: element.getBoundingClientRect() }))
            .filter(({ box }) => box.width > 1 && box.height > 1 && (box.width < 24 || box.height < 24))
            .map(
              ({ element, box }) =>
                `${element.getAttribute("aria-label") ?? element.textContent.trim().slice(0, 40)} ${Math.round(box.width)}x${Math.round(box.height)}`,
            ),
        }));
        const isWholePage = (entry.kind === "page" || entry.kind === "prototype") && !entry.fragment;
        const rules = isWholePage ? [] : ["landmark-one-main", "page-has-heading-one", "region"];
        const axe = await new AxeBuilder({ page }).disableRules(rules).exclude("nextjs-portal").analyze();

        report.push({
          id: entry.id,
          state: state.id,
          width,
          theme,
          screenshot: name,
          ...layout,
          accessibility: axe.violations.map(
            (violation) => `${violation.id} (${violation.impact}): ${violation.nodes.length}`,
          ),
          errors,
        });
        await context.close();
      }
    }
  }
}

await browser.close();
await writeFile(path.join(out, "report.json"), JSON.stringify(report, null, 2));

const failing = report.filter(
  (row) => row.overflow > 0 || row.smallTargets.length || row.accessibility.length || row.errors.length,
);

console.log(`${report.length} screenshots in ${out}; ${failing.length} with findings (report.json)`);
