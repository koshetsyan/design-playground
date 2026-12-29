// Pictures of the chosen views, and what is wrong with each, as text and in report.json.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";

import { firstLine, inTime, LIMIT, openDrawer, PICTURE } from "./draw.mjs";
import { checkChoices, chooseEntries, countOf, listReasons, listViews, nameView, THEMES } from "./views.mjs";

// Rules about a whole page, which a component on its own cannot keep.
const PAGE_RULES = ["landmark-one-main", "page-has-heading-one", "region"];

const NO_FAULTS = { overflow: 0, targets: [], accessibility: [] };

async function findFaults(page, kind) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;

    return Math.max(0, root.scrollWidth - root.clientWidth);
  });
  const isWholePage = kind === "page" || kind === "prototype";
  const rules = Object.fromEntries((isWholePage ? [] : PAGE_RULES).map((rule) => [rule, { enabled: false }]));

  // One call, since `disableRules` would replace what turns this rule on.
  rules["target-size"] = { enabled: true };

  const { violations } = await new AxeBuilder({ page }).options({ rules }).analyze();
  const listSelectors = (violation) => violation.nodes.map((node) => node.target.flat().join(" "));

  return {
    overflow,
    targets: violations.filter((violation) => violation.id === "target-size").flatMap(listSelectors),
    accessibility: violations
      .filter((violation) => violation.id !== "target-size")
      .map((violation) => `${violation.id} (${violation.impact}): ${listSelectors(violation).join(", ")}`),
  };
}

/** One row of the report, with the picture saved in `out`. */
async function shootView(drawEntry, view, out) {
  const { entry, state, screen, width, theme } = view;
  const { page, failure, errors } = await drawEntry(entry, view);

  let reason = failure;
  let faults = NO_FAULTS;

  try {
    if (reason === null) {
      // A page can stop after it has drawn, and then it answers nothing.
      try {
        faults = await inTime(findFaults(page, entry.kind), `It stopped answering within ${LIMIT}.`);
      } catch (error) {
        reason = firstLine(error.message);
      }
    }

    let screenshot = "";
    let picture = null;

    try {
      picture = await inTime(page.screenshot(PICTURE), `Its picture was not taken within ${LIMIT}.`);
    } catch (error) {
      reason ??= firstLine(error.message);
    }

    // A folder that cannot be written is the command's fault and not the entry's, so it is not caught.
    if (picture) {
      screenshot = `${nameView(view)}.png`;
      await writeFile(path.join(out, screenshot), picture);
    }

    return { id: entry.id, state, screen, width, theme, screenshot, failure: reason, ...faults, errors: [...errors] };
  } finally {
    await page.context().close();
  }
}

/** The findings of a row as text, or nothing. */
function describeFindings({ failure, overflow, targets, accessibility, errors }) {
  const reasons = listReasons(failure, errors);

  return [
    failure !== null && `did not draw: ${reasons.shift()}`,
    overflow > 0 && `${overflow} px of sideways overflow`,
    targets.length > 0 && `small targets too close: ${targets.join(", ")}`,
    ...accessibility,
    ...reasons.map((reason) => `error: ${reason}`),
  ]
    .filter(Boolean)
    .join("; ");
}

export async function takeScreenshots(settings) {
  const { folder, list, ids, states, screens, values, widths = list.widths, themes = THEMES } = settings;
  const entries = chooseEntries(list, ids);

  checkChoices(entries, { states, screens, values });

  const views = listViews(entries, { states, screens }).flatMap((view) =>
    widths.flatMap((width) => themes.map((theme) => ({ ...view, width, theme, values }))),
  );
  const out = path.resolve(settings.out);
  const drawer = await openDrawer({ folder });
  const rows = [];
  let withFindings = 0;

  try {
    await mkdir(out, { recursive: true });

    for (const view of views) {
      const row = await shootView(drawer.drawEntry, view, out);
      const findings = describeFindings(row);

      rows.push(row);
      if (!findings) continue;
      withFindings += 1;
      console.log(`${nameView(view)}: ${findings}`);
    }
  } finally {
    await drawer.close();
  }

  await writeFile(path.join(out, "report.json"), `${JSON.stringify(rows, null, 2)}\n`);
  const taken = rows.filter((row) => row.screenshot !== "").length;

  console.log(`${countOf(taken, "screenshot")} in ${out}; ${withFindings} with findings (report.json)`);

  return list.problems.length > 0 || rows.some((row) => row.failure !== null) ? 1 : 0;
}
