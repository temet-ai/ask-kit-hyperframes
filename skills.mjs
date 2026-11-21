// The HyperFrames skill family as an index of sections: the user's own skills (SKILLS_DIR, default ~/.claude/skills) and the
// installed plugin's skills. A question gets ranked sections with path:line and a few opening lines,
// never a whole skill. Where a user skill and a plugin skill share a name (and a file), the user's
// copy is the one indexed; plugin-only files of that skill stay searchable.
import fs from "node:fs";
import path from "node:path";
import { HOME, clip, expand, ls, readJson, rd, stat, tilde, tokens, walk } from "./lib.mjs";

// Skills that hold the contract and the commands rank above the workflow skills that repeat parts of them.
const CORE = new Set(["hyperframes", "hyperframes-core", "hyperframes-cli", "hyperframes-animation", "hyperframes-audio", "hyperframes-registry", "hyperframes-keyframes", "hyperframes-creative", "hyperframes-studio", "media-use"]);
const USER_FAMILY = /^(hyperframes(-[a-z]+)?|media-use|reverse-any-video|style-sampling)$/;
const SKIP_DIRS = new Set(["node_modules", ".git", "scripts", "assets", "themes", "dna", "fonts", "luts"]);

// Words people use, mapped to the words the skills use. A hint at half weight unless the skills lack the word.
const ALIASES = [
  [/subtitle|caption/, ["caption", "transcribe", "subtitle"]],
  [/voice ?over|narrat|\bvo\b|\btts\b|speech/, ["voiceover", "tts", "narration", "audio"]],
  [/music|song|soundtrack|beat/, ["music", "audio", "beats"]],
  [/\bsfx\b|sound effect|sound/, ["sound", "audio", "sfx"]],
  [/mix|duck|loudness|volume|gain|fade out|fade in/, ["audio", "mix", "duck", "volume", "gain"]],
  [/crt|scanline|glitch|grain|vhs|chromatic|shimmer/, ["registry", "catalog", "block", "component"]],
  [/\b(why|fail|fails|failing|failed|error|errors|warning|lint|invalid|valid)\b/, ["check", "lint", "finding", "fix"]],
  [/paused|seek|determinis|frame by frame|repeat/, ["paused", "timeline", "seek", "determinism", "__timelines"]],
  [/fps|frame rate/, ["fps", "frame", "rate"]],
  [/vertical|portrait|9:16|aspect|resolution|\bsize\b/, ["width", "height", "aspect", "vertical", "resolution"]],
  [/render|export|mp4|output file|deliver/, ["render", "quality", "mp4"]],
  [/transition|wipe|crossfade|cut\b/, ["transition", "crossfade", "cut"]],
  [/overflow|cut off|clipped|off.?screen|off the (frame|canvas)/, ["overflow", "layout", "canvas", "clipped"]],
  [/font|typeface/, ["font", "font-face", "family"]],
  [/\bgsap\b|tween|ease|easing/, ["gsap", "tween", "ease", "timeline"]],
  [/remotion/, ["remotion", "port"]],
  [/\bsnapshot|screenshot|look at (a|the) frame/, ["snapshot", "frame", "png"]],
  [/history|undo|who changed/, ["history", "undo", "revision"]],
  [/studio|desktop app|framey/, ["studio", "desktop", "preview"]],
  [/tailwind/, ["tailwind"]],
  [/adapter|runtime|which (library|engine)|gsap (or|vs) |lottie|three\.?js/, ["picking", "runtime", "adapter", "routing"]],
];

/** Front matter (`key: value`, folded `>` values joined) and the line it ends on. */
function frontMatter(lines) {
  const fm = {};
  if (lines[0]?.trim() !== "---") return { fm, end: 0, descLine: 0 };
  let i = 1, key = null, descLine = 0;
  for (; i < lines.length && lines[i].trim() !== "---"; i++) {
    const m = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(lines[i]);
    if (m) { key = m[1]; fm[key] = m[2].replace(/^[>|]-?$/, "").replace(/^"(.*)"$/, "$1"); if (key === "description") descLine = i + 1; }
    else if (key) fm[key] = (fm[key] + " " + lines[i].trim()).trim();
  }
  return { fm, end: i + 1, descLine };
}

export function parseMd(text) {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const { fm, end, descLine } = frontMatter(lines);
  const heads = [];
  let fence = false;
  for (let i = end; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) fence = !fence;
    const m = !fence && /^(#{1,6})\s+(.+?)\s*#*$/.exec(lines[i]);
    if (m) heads.push({ level: m[1].length, heading: m[2].replace(/`/g, ""), line: i + 1 });
  }
  const trail = [];
  const sections = heads.map((h, k) => {
    trail.length = h.level - 1;
    trail[h.level - 1] = h.heading;
    return { ...h, trail: trail.filter(Boolean).join(" > "), end: (heads[k + 1]?.line ?? lines.length + 1) - 1 };
  });
  return { lines, fm, sections, descLine, bodyStart: end + 1 };
}

/** Rows of every Markdown table in a file: {line, cells}. */
export function tableRows(lines) {
  const out = [];
  let fence = false;
  lines.forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    if (fence || !/^\s*\|/.test(l) || /^\s*\|[\s:|-]+\|?\s*$/.test(l)) return;
    out.push({ line: i + 1, cells: l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim()) });
  });
  return out;
}

/** The plugin folder the `hyperframes` plugin is installed in (its version folder), or null. */
export function findPlugin(settingDir) {
  if (settingDir) { const d = path.resolve(expand(settingDir)); if (stat(d)) return { root: d, version: path.basename(d), from: "setting" }; }
  const j = readJson(path.join(HOME, ".claude/plugins/installed_plugins.json"));
  const key = Object.keys(j?.plugins ?? {}).find((k) => /^hyperframes@/.test(k));
  const e = key && j.plugins[key].find((x) => x.scope === "user") ? j.plugins[key].find((x) => x.scope === "user") : key && j.plugins[key][0];
  if (e?.installPath && stat(e.installPath)) return { root: e.installPath, version: e.version, from: "installed_plugins.json" };
  return null;
}

export function createSkills({ userSkillsDir, plugin }) {
  let cache = null;
  const userDir = path.resolve(expand(userSkillsDir || "~/.claude/skills"));
  const pluginSkills = plugin ? path.join(plugin.root, "skills") : null;

  function load() {
    if (cache) return cache;
    const skills = new Map(); // name -> {name, user, plugin, files: Map(rel -> file)}
    const addSkill = (name, dir, source) => {
      const s = skills.get(name) ?? { name, userDir: null, pluginDir: null, files: new Map() };
      if (source === "user") s.userDir = dir; else s.pluginDir = dir;
      skills.set(name, s);
      for (const abs of walk(dir, { depth: 5, skip: SKIP_DIRS, file: (p, n) => /\.md$/i.test(n) })) {
        const rel = path.relative(dir, abs).split(path.sep).join("/");
        // User skills are added first, so their file wins. Both entry skills stay: the plugin's SKILL.md holds routing the user's does not.
        const key = s.files.has(rel) ? (rel === "SKILL.md" ? "SKILL.md (plugin)" : null) : rel;
        if (!key) continue;
        const text = fs.readFileSync(abs, "utf8");
        s.files.set(key, { skill: name, rel: key, abs, source, label: tilde(abs), md: parseMd(text) });
      }
    };
    for (const e of ls(userDir)) if (e.isDirectory() || e.isSymbolicLink()) if (USER_FAMILY.test(e.name) && stat(path.join(userDir, e.name, "SKILL.md"))) addSkill(e.name, path.join(userDir, e.name), "user");
    if (pluginSkills) for (const e of ls(pluginSkills)) if ((e.isDirectory() || e.isSymbolicLink()) && stat(path.join(pluginSkills, e.name, "SKILL.md"))) addSkill(e.name, path.join(pluginSkills, e.name), "plugin");

    const sections = [];
    for (const s of skills.values()) {
      for (const f of s.files.values()) {
        const where = (ln) => `${f.label}:${ln}`;
        if (f.rel.startsWith("SKILL.md") && f.md.fm.description) {
          sections.push({ skill: s.name, source: f.source, file: f, rel: f.rel, heading: `${s.name} (description)`, trail: `${s.name} description`, level: 0, line: f.md.descLine, end: f.md.descLine, ref: where(f.md.descLine), text: f.md.fm.description, desc: true });
        }
        for (const sec of f.md.sections) sections.push({ skill: s.name, source: f.source, file: f, rel: f.rel, ...sec, ref: where(sec.line), text: f.md.lines.slice(sec.line, sec.end).join("\n") });
      }
    }
    // Document frequency of each word across sections, for weighting.
    const df = new Map();
    for (const sec of sections) {
      sec.head = tokens(sec.trail + " " + sec.rel + " " + sec.skill);
      sec.body = tokens(sec.text);
      sec.tf = new Map();
      for (const t of sec.body) sec.tf.set(t, (sec.tf.get(t) ?? 0) + 1);
      for (const t of new Set([...sec.head, ...sec.body])) df.set(t, (df.get(t) ?? 0) + 1);
    }
    return (cache = { skills, sections, df, n: sections.length });
  }

  const opening = (sec, n = 3) => {
    const out = [];
    for (let i = sec.line; i < sec.end && out.length < n; i++) {
      const l = sec.file.md.lines[i];
      if (l.trim() && !/^\s*(```|~~~|\|[\s:|-]+\|?\s*$)/.test(l)) out.push(clip(l.trim(), 170));
    }
    return out;
  };
  const view = (sec, extra = {}) => ({ ref: sec.ref, skill: sec.skill, source: sec.source, heading: sec.desc ? sec.heading : sec.trail.split(" > ").slice(-3).join(" > "), lines: sec.end - sec.line + 1, opening: sec.desc ? [clip(sec.text, 200)] : opening(sec, 2).map((l) => clip(l, 150)), ...extra });

  function wanted(q) {
    const lower = String(q).toLowerCase();
    const raw = [...new Set(tokens(q))];
    const alias = new Set();
    for (const [re, add] of ALIASES) if (re.test(lower)) for (const a of tokens(add.join(" "))) if (!raw.includes(a)) alias.add(a);
    return { raw, alias: [...alias] };
  }

  /** Sections that answer a question, best first. */
  function search(q, { skill, max = 5, matches = 1, rel } = {}) {
    const { sections, df, n } = load();
    const { raw, alias } = wanted(q);
    const idf = (t) => Math.log(1 + n / (1 + (df.get(t) ?? 0)));
    const lower = String(q).toLowerCase();
    const scored = [];
    for (const s of sections) {
      if (skill && s.skill !== skill) continue;
      if (rel && !s.rel.includes(rel)) continue;
      let score = 0, hit = 0;
      for (const [list, w] of [[raw, 1], [alias, 0.45]]) for (const t of list) {
        const inHead = s.head.includes(t), tf = s.tf.get(t) ?? 0;
        if (inHead || tf) hit += list === raw ? 1 : 0;
        score += idf(t) * w * ((inHead ? 3 : 0) + Math.min(tf, 3));
      }
      if (!score) continue;
      for (let i = 0; i + 1 < raw.length; i++) if (s.text.toLowerCase().includes(`${raw[i]} ${raw[i + 1]}`) || s.trail.toLowerCase().includes(`${raw[i]} ${raw[i + 1]}`)) score += 3;
      for (const code of lower.match(/[a-z]+(?:_[a-z0-9]+)+/g) ?? []) if (s.text.includes(code)) score += 12;
      if (raw.length > 1) score *= 0.6 + 0.4 * (hit / raw.length);
      score = (score / (1 + (s.end - s.line) / 180)) * (s.source === "user" ? 1.2 : 1) * (CORE.has(s.skill) ? 1.25 : 1) * (s.level === 1 ? 0.7 : 1) * (/credits?|references?\b|see also|changelog|license|acknowledg/i.test(s.heading) && !/^references?$/i.test(s.heading) ? 0.4 : 1);
      scored.push({ s, score });
    }
    scored.sort((a, b) => b.score - a.score);
    const want = [...raw, ...alias];
    // The workflow skills repeat some files word for word: show a section once.
    const seen = new Set();
    const unique = scored.filter(({ s }) => { const k = s.trail + "\u0000" + s.text.slice(0, 200); if (seen.has(k)) return false; seen.add(k); return true; });
    const results = unique.slice(0, max).map(({ s, score }) => {
      const found = [];
      for (let i = s.line; i < s.end && found.length < matches; i++) {
        const l = s.file.md.lines[i];
        if (!l.trim() || /^\s*(```|~~~)/.test(l)) continue;
        const lt = tokens(l);
        if (raw.some((t) => lt.includes(t)) && (lt.filter((t) => want.includes(t)).length >= Math.min(2, raw.length) || raw.length === 1)) found.push(`${i + 1}: ${clip(l.trim(), 150)}`);
      }
      return view(s, { ...(found.length ? { matchedLines: found } : {}), score: Math.round(score * 10) / 10 });
    });
    return { query: q, searchedFor: [...raw, ...alias.map((a) => `${a}~`)], sections: n, found: scored.length, results };
  }

  /** One section's text by the ref a search printed (`path:line`; any line inside the section works). */
  function section(ref, { max = 90 } = {}) {
    const { sections } = load();
    const m = /^(.*):(\d+)$/.exec(String(ref).trim());
    if (!m) throw new Error(`ref must be path:line as a search printed it, got "${ref}"`);
    const abs = path.resolve(expand(m[1])), line = Number(m[2]);
    const cands = sections.filter((s) => s.file.abs === abs && !s.desc && s.line <= line && s.end >= line);
    const s = cands.sort((a, b) => b.line - a.line)[0];
    if (!s) {
      const f = [...load().skills.values()].flatMap((k) => [...k.files.values()]).find((x) => x.abs === abs);
      if (!f) throw new Error(`${m[1]} is not one of the indexed skill files; search first`);
      const to = Math.min(f.md.lines.length, line + max - 1);
      return { ref, skill: f.skill, heading: "(before the first heading)", from: line, to, cut: 0, text: f.md.lines.slice(line - 1, to).map((l, i) => `${line + i}: ${l}`).join("\n") };
    }
    // The section's own text and its sub-sections, up to the next heading of the same or a higher level.
    let to = s.end;
    for (const x of sections) if (x.file === s.file && !x.desc && x.line > s.line && x.level > s.level && x.line <= to + 1 && x.line === to + 1) to = x.end;
    const total = to - s.line + 1;
    const stop = Math.min(to, s.line + max - 1);
    return { ref: `${s.file.label}:${s.line}`, skill: s.skill, source: s.source, heading: s.trail, from: s.line, to: stop, cut: to - stop, total, text: s.file.md.lines.slice(s.line - 1, stop).map((l, i) => `${s.line + i}: ${l}`).join("\n") };
  }

  /** The first section of a skill whose heading holds every word. */
  function find(skill, ...words) {
    const { sections } = load();
    const w = words.map((x) => x.toLowerCase());
    const s = sections.find((x) => x.skill === skill && !x.desc && w.every((y) => x.trail.toLowerCase().includes(y)));
    return s ? view(s) : null;
  }

  function list() {
    const { skills } = load();
    return [...skills.values()].map((s) => {
      const main = s.files.get("SKILL.md");
      return { name: s.name, from: s.userDir && s.pluginDir ? "user (shadows the plugin's skill of the same name)" : s.userDir ? "user" : "plugin", entry: main?.label, files: s.files.size, sections: [...s.files.values()].reduce((a, f) => a + f.md.sections.length, 0), description: clip(main?.md.fm.description ?? "", 200) };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Which skill owns a kind of video or job, from the entry skills' routing tables and the skills' descriptions. */
  function route(q, { max = 4 } = {}) {
    const { skills, sections } = load();
    const { raw, alias } = wanted(q);
    const all = [...raw, ...alias];
    const idf = (t) => Math.log(1 + load().n / (1 + (load().df.get(t) ?? 0)));
    const rows = [];
    for (const name of ["hyperframes"]) {
      const s = skills.get(name);
      if (!s) continue;
      for (const f of [...s.files.values()].filter((x) => x.rel.startsWith("SKILL.md"))) {
        for (const r of tableRows(f.md.lines)) {
          const text = r.cells.join(" ");
          const t = tokens(text);
          const score = all.reduce((a, w) => a + (t.includes(w) ? idf(w) * (raw.includes(w) ? 1 : 0.4) : 0), 0);
          if (score < 2) continue;
          const sec = [...f.md.sections].reverse().find((x) => x.line <= r.line);
          const priority = /^\d+$/.test(r.cells[0]) ? Number(r.cells[0]) : null;
          rows.push({ score: score * (priority != null ? 1.3 : 1), priority, ref: `${f.label}:${r.line}`, source: f.source, under: sec?.trail ?? "", request: r.cells.length > 1 ? r.cells.slice(0, -1).join(" | ") : r.cells[0], goesTo: r.cells[r.cells.length - 1] });
        }
      }
    }
    rows.sort((a, b) => b.score - a.score || (a.priority ?? 99) - (b.priority ?? 99));
    const best = rows[0]?.score ?? 0;
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i].score < best * 0.5) rows.splice(i, 1);
    const descs = sections.filter((x) => x.desc).map((x) => {
      const t = new Set([...x.body, ...x.head]);
      return { x, score: all.reduce((a, w) => a + (t.has(w) ? idf(w) * (raw.includes(w) ? 1 : 0.4) : 0), 0) };
    }).filter((d) => d.score >= 2).sort((a, b) => b.score - a.score).slice(0, max);
    const notes = [];
    const entry = [...(skills.get("hyperframes")?.files.values() ?? [])].filter((f) => f.rel.startsWith("SKILL.md"));
    for (const f of entry) {
      const amb = f.md.sections.find((x) => /ambigu/i.test(x.heading));
      if (amb) for (let i = amb.line; i < amb.end; i++) {
        const l = f.md.lines[i];
        if (/^-\s/.test(l) && raw.filter((w) => tokens(l).includes(w)).length >= 2) notes.push({ ref: `${f.label}:${i + 1}`, text: clip(l.replace(/^-\s*/, ""), 260) });
      }
    }
    return { query: q, routing: rows.slice(0, max).map(({ score, ...r }) => r), skillsByDescription: descs.map(({ x, score }) => ({ skill: x.skill, source: x.source, ref: x.ref, description: clip(x.text, 240), score: Math.round(score * 10) / 10 })), notes: notes.slice(0, 3) };
  }

  return { load, search, section, find, list, route, wanted, userDir, pluginSkills };
}
