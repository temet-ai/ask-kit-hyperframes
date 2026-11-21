export const meta = {
  purpose:
    "Registry blocks and components that match a named visual or effect (CRT scanlines, film grain, glitch, a lower third, a bar chart, a transition), best first: what each does, its size and length for a block, its variables, the command that adds it and where it installs. Read from the plugin's copy of the registry; nothing is fetched, so the catalog is the plugin's release, which can be older than the CLI's. A block is a scene mounted with data-composition-src; a component is a snippet merged into a scene; an example is a whole project from `hyperframes init --example`. With name, one item exactly.",
  params: { q: "the visual or effect in plain English, required unless name is given", name: "an exact item name", type: "block, component or example", tag: "a registry tag, for example caption or transition", max: "items to return, default 6" },
  returns: "{query, searchedFor, catalog:{blocks, components, examples, from}, found, results:[{name, kind, does, tags, size?, seconds?, variables?, add, installsAt?}], wiring:{block:'path:line', component:'path:line'}, cut?}",
  example: 'await scripts.run("block", { q: "CRT scanlines" })',
};

export default async function ({ hf }, { q, name, type, tag, max = 6 } = {}) {
  if (name) { const b = hf.block(name); if (!b) throw new Error(`no registry item named ${name}; search with q`); return { results: [b], wiring: wiring(hf) }; }
  if (!q) throw new Error("q is required: the visual or effect in plain English");
  const r = hf.blocks(q, { type, tag, max });
  r.wiring = wiring(hf);
  hf.fit(r, ["results"], 3800);
  if (!r.results.length) r.note = "nothing in the catalog matched; the registry skill says to report that before hand-building the move (npx hyperframes feedback --search-miss), and it is searched in English";
  return r;
}

function wiring(hf) {
  return {
    block: hf.find("hyperframes-registry", "wiring blocks")?.ref ?? null,
    component: hf.find("hyperframes-registry", "wiring components")?.ref ?? null,
  };
}
