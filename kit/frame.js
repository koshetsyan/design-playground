// For a plain page that is an entry of the preview. It does what CONTRACT.md asks of a frame: the
// theme, the options and states, live updates and the ready mark. The page only draws.
//
//   import { preview } from "/kit/frame.js";
//   preview(({ state, values }) => { ... });
export async function preview(draw) {
  const page = document.documentElement;
  const query = new URLSearchParams(location.search);
  const manifest = await (await fetch("/manifest.json")).json();
  const entry = manifest.entries.find((candidate) => candidate.frame === location.pathname);

  if (!entry) throw new Error(`No entry in the manifest has the frame ${location.pathname}`);

  const state = entry.states.find((candidate) => candidate.id === query.get("state")) ?? entry.states[0];
  let chosen = Object.fromEntries(
    [...query].filter(([name]) => name.startsWith("c.")).map(([name, value]) => [name.slice(2), value]),
  );

  // What a state sets wins over what was chosen.
  const show = () => {
    const values = Object.fromEntries(
      Object.entries(entry.controls ?? {}).map(([name, control]) => {
        const value = String(state.values?.[name] ?? chosen[name] ?? control.initial);

        return [name, control.kind === "boolean" ? value === "true" : value];
      }),
    );

    draw({ state: state.id, values });
  };

  addEventListener("message", (event) => {
    if (event.origin !== location.origin || event.data?.type !== "preview:update") return;
    page.dataset.theme = event.data.theme;
    chosen = event.data.values;
    show();
  });

  page.dataset.theme = query.get("theme") ?? "light";
  show();
  page.setAttribute("data-preview-live", "");
  page.setAttribute("data-preview-ready", "");
}
