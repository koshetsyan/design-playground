// Draws every state and screen of the chosen entries once, and says which fail.
import { openDrawer } from "./draw.mjs";
import { chooseEntries, countOf, describeView, listReasons, listViews } from "./views.mjs";

const AT_A_TIME = 2;

/** The line of a view that fails, or nothing. */
async function checkView(drawEntry, view) {
  const { page, failure, errors } = await drawEntry(view.entry, { ...view, width: 1440, theme: "light", values: {} });

  await page.context().close();

  const reasons = listReasons(failure, errors);

  return reasons.length > 0 ? `FAILED ${describeView(view)}: ${reasons.join("; ")}` : null;
}

export async function checkEntries({ folder, list, ids }) {
  const views = listViews(chooseEntries(list, ids));
  const drawer = await openDrawer({ folder });
  let failed = 0;

  try {
    for (let next = 0; next < views.length; next += AT_A_TIME) {
      const pair = views.slice(next, next + AT_A_TIME);

      for (const line of await Promise.all(pair.map((view) => checkView(drawer.drawEntry, view)))) {
        if (line === null) continue;
        failed += 1;
        console.log(line);
      }
    }
  } finally {
    await drawer.close();
  }

  const problems = list.problems.length;
  const named = problems > 0 ? ` The list has ${countOf(problems, "problem")}, named above.` : "";

  console.log(`${countOf(views.length, "view")} drawn, ${failed} failed.${named}`);

  return failed > 0 || problems > 0 ? 1 : 0;
}
