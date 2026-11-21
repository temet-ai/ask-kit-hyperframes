// The registry catalog from the plugin's own copy (registry/blocks, components, examples): what each
// item is, what it does and the command that adds it. Read from files; nothing is fetched.
import path from "node:path";
import { clip, ls, readJson, tokens } from "./lib.mjs";

const SYN = [
  [/crt|scanline|retro tv|old tv/, ["crt", "scanline", "vhs", "retro", "tv"]],
  [/glitch|datamosh/, ["glitch", "rgb", "split", "chromatic"]],
  [/grain|noise|film/, ["grain", "film", "noise", "texture"]],
  [/chart|graph|bar|numbers|stat/, ["chart", "data", "bar", "graph"]],
  [/lower third|name tag|name strap/, ["lower", "third", "lt", "name"]],
  [/caption|subtitle/, ["caption", "subtitle"]],
  [/transition|wipe|cut between|whip/, ["transition", "wipe", "cut", "whip"]],
  [/title|headline|kinetic/, ["title", "kinetic", "type", "headline"]],
  [/shake|handheld/, ["shake", "camera"]],
  [/zoom|push in|dolly/, ["zoom", "dolly", "camera"]],
  [/terminal|code|diff/, ["code", "terminal", "diff"]],
  [/map|globe|location/, ["map", "globe", "geo"]],
  [/confetti|particles|sparkle/, ["confetti", "particles", "sparkle"]],
  [/chat|message|bubble/, ["chat", "message", "ui"]],
];

export function createRegistry({ plugin }) {
  let cache = null;
  const root = plugin ? path.join(plugin.root, "registry") : null;

  function load() {
    if (cache) return cache;
    const items = [];
    if (root) for (const [dir, kind] of [["blocks", "block"], ["components", "component"], ["examples", "example"]]) {
      for (const e of ls(path.join(root, dir))) {
        if (!e.isDirectory()) continue;
        const j = readJson(path.join(root, dir, e.name, "registry-item.json"));
        if (!j) continue;
        const words = tokens(`${j.name.replace(/-/g, " ")} ${j.title ?? ""} ${j.description ?? ""} ${(j.tags ?? []).join(" ")}`);
        items.push({
          kind, name: j.name, title: j.title ?? j.name, description: j.description ?? "", tags: j.tags ?? [],
          dimensions: j.dimensions ?? null, duration: j.duration ?? null, variables: (j.variables ?? []).map((v) => v.id),
          files: (j.files ?? []).map((f) => f.target ?? f.path), dependencies: j.registryDependencies ?? j.dependencies ?? [],
          dir: path.join(root, dir, e.name), head: tokens(`${j.name.replace(/-/g, " ")} ${j.title ?? ""} ${(j.tags ?? []).join(" ")}`), words,
        });
      }
    }
    const df = new Map();
    for (const it of items) for (const t of new Set(it.words)) df.set(t, (df.get(t) ?? 0) + 1);
    return (cache = { items, df });
  }

  const addCmd = (it) => (it.kind === "example" ? `hyperframes init <dir> --example ${it.name}` : `hyperframes add ${it.name}`);
  const installAt = (it) => (it.kind === "block" ? `compositions/${it.name}.html` : it.kind === "component" ? `compositions/components/${it.name}.html` : null);
  const view = (it, extra = {}) => ({
    name: it.name, kind: it.kind, does: clip(it.description, 150), tags: it.tags.slice(0, 4),
    ...(it.dimensions ? { size: `${it.dimensions.width}x${it.dimensions.height}` } : {}), ...(it.duration ? { seconds: it.duration } : {}),
    ...(it.variables.length ? { variables: it.variables.slice(0, 6) } : {}), add: addCmd(it), ...(installAt(it) ? { installsAt: installAt(it) } : {}), ...extra,
  });

  /** Items that match a named visual or effect, best first. */
  function search(q, { type, tag, max = 6 } = {}) {
    const { items, df } = load();
    const lower = String(q).toLowerCase();
    const raw = [...new Set(tokens(q))];
    const alias = new Set();
    for (const [re, add] of SYN) if (re.test(lower)) for (const a of tokens(add.join(" "))) if (!raw.includes(a)) alias.add(a);
    const idf = (t) => Math.log(1 + items.length / (1 + (df.get(t) ?? 0)));
    const scored = [];
    for (const it of items) {
      if (type && it.kind !== type) continue;
      if (tag && !it.tags.includes(tag)) continue;
      let score = 0, hits = 0;
      for (const [list, w] of [[raw, 1], [[...alias], 0.45]]) for (const t of list) {
        const inHead = it.head.includes(t), inBody = it.words.includes(t);
        if (inHead || inBody) { if (list === raw) hits++; score += idf(t) * w * ((inHead ? 3 : 0) + (inBody ? 1 : 0)); }
      }
      if (it.name === lower.trim().replace(/\s+/g, "-")) score += 30;
      if (!score) continue;
      if (raw.length > 1) score *= 0.5 + 0.5 * (hits / raw.length);
      scored.push({ it, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return { query: q, searchedFor: [...raw, ...[...alias].map((a) => `${a}~`)], catalog: { blocks: items.filter((i) => i.kind === "block").length, components: items.filter((i) => i.kind === "component").length, examples: items.filter((i) => i.kind === "example").length, from: plugin?.version ? `plugin ${plugin.version}` : null }, found: scored.length, results: scored.slice(0, max).map(({ it }) => view(it)) };
  }

  const byName = (name) => { const it = load().items.find((i) => i.name === name); return it ? view(it) : null; };
  const names = () => new Set(load().items.map((i) => i.name));
  const kindOf = (name) => load().items.find((i) => i.name === name)?.kind ?? null;
  return { search, byName, names, kindOf, load, view };
}
