// Reading a HyperFrames project from its files: compositions, clips and their timing, assets and
// whether each file exists, registry items installed, the state the CLI keeps in .hyperframes
// (video-state.json, cache/check.json, artifacts/checks/*.json) and what the last check reported.
// Nothing is run and nothing is written.
import fs from "node:fs";
import path from "node:path";
import { SECRET, clip, exists, fit, isDir, ls, rd, readJson, localTime, stat, walk } from "./lib.mjs";

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const SKIP = new Set(["node_modules", ".git", "target", "dist", "build", ".next", ".cache", "worktrees", ".claude", ".venv", ".hyperframes", "renders", "coverage"]);
const MEDIA_EXT = /\.(mp4|webm|mov|gif)$/i;

const num = (v) => { if (v == null || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const round = (n) => (n == null ? null : Math.round(n * 1000) / 1000);

/** Elements of an HTML file with their attributes, line and parent. Script and style bodies are skipped. */
export function parseHtml(text) {
  const els = [], stack = [];
  const nl = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) nl.push(i + 1);
  const lineAt = (idx) => { let lo = 0, hi = nl.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (nl[mid] <= idx) lo = mid; else hi = mid - 1; } return lo + 1; };
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[0].startsWith("<!--")) continue;
    const [, closing, rawTag, rawAttrs, selfClose] = m;
    const tag = rawTag.toLowerCase();
    if (closing) {
      for (let k = stack.length - 1; k >= 0; k--) if (els[stack[k]].tag === tag) { stack.length = k; break; }
      continue;
    }
    const attrs = {};
    for (const a of rawAttrs.matchAll(/([^\s=\/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? "";
    const el = { tag, attrs, line: lineAt(m.index), parent: stack.length ? stack[stack.length - 1] : -1, depth: stack.length };
    els.push(el);
    if (tag === "script" || tag === "style") { const end = text.toLowerCase().indexOf(`</${tag}`, re.lastIndex); if (end > 0) re.lastIndex = end; if (!selfClose) stack.push(els.length - 1); continue; }
    if (!VOID.has(tag) && !selfClose) stack.push(els.length - 1);
  }
  return { els, lineAt, text };
}

const isTimed = (e) => "data-start" in e.attrs || "data-composition-id" in e.attrs || (["audio", "video"].includes(e.tag) && e.attrs.src);

export function createProjects({ skills, registry }) {
  const regNames = () => registry.names();

  /** Is this folder a HyperFrames project, or what is left of one? */
  function probe(dir) {
    const hasState = exists(path.join(dir, ".hyperframes", "video-state.json"));
    const hasCfg = exists(path.join(dir, "hyperframes.json"));
    const idx = rd(path.join(dir, "index.html"));
    const comp = !!idx && /data-composition-id\s*=/.test(idx);
    if (!hasState && !hasCfg && !comp) return null;
    return { hasState, hasCfg, hasIndex: !!idx, composition: comp };
  }

  /** Every project under a folder (or the folder itself). */
  function find(root, { depth = 4, max = 40 } = {}) {
    const base = path.resolve(root);
    const out = [];
    (function go(d, n) {
      if (out.length >= max) return;
      const p = probe(d);
      if (p) { out.push({ dir: d, ...p }); return; }
      if (n >= depth) return;
      for (const e of ls(d)) {
        if (!(e.isDirectory() || e.isSymbolicLink()) || SKIP.has(e.name) || (e.name.startsWith(".") && e.name !== ".")) continue;
        const sub = path.join(d, e.name);
        if (isDir(sub)) go(sub, n + 1);
      }
    })(base, 0);
    return out;
  }

  function resolveDir(p, fallback) {
    const dir = path.resolve(p || fallback);
    if (probe(dir)) return dir;
    const hit = find(dir, { depth: 3, max: 2 });
    if (hit.length === 1) return hit[0].dir;
    if (hit.length > 1) throw new Error(`${dir} holds several projects (${hit.map((h) => path.basename(h.dir)).join(", ")}...); name one`);
    throw new Error(`${dir} is not a HyperFrames project (no hyperframes.json, no .hyperframes/video-state.json, no index.html with data-composition-id)`);
  }

  // ------------------------------------------------------------------ files, clips, assets

  function readHtml(dir, abs, cache) {
    if (cache.has(abs)) return cache.get(abs);
    const text = SECRET.test(abs) ? null : rd(abs);
    const v = text == null ? null : { abs, rel: path.relative(dir, abs).split(path.sep).join("/"), ...parseHtml(text) };
    cache.set(abs, v);
    return v;
  }

  function rootOf(file) {
    return file.els.find((e) => "data-composition-id" in e.attrs) ?? null;
  }

  function describeRoot(file, el, extra = {}) {
    const a = el.attrs;
    return { id: a["data-composition-id"], file: file.rel, line: el.line, duration: num(a["data-duration"]), width: num(a["data-width"]), height: num(a["data-height"]), fps: num(a["data-fps"]), start: num(a["data-start"]), ...extra };
  }

  /** Timed elements of a file, with times local to the file's own root. Sub-composition hosts are followed. */
  function clipsOf(dir, file, offset, hostId, depthLeft, cache, rows, comps, seen) {
    const { els } = file;
    const root = rootOf(file);
    const base = root ? els.indexOf(root) : -1;
    for (let i = 0; i < els.length; i++) {
      const e = els[i];
      if (!isTimed(e) || i === base) continue;
      if (base >= 0 && i < base) continue;
      const a = e.attrs;
      const start = num(a["data-start"]);
      const duration = num(a["data-duration"]);
      const endAttr = num(a["data-end"]);
      const end = duration != null && start != null ? start + duration : endAttr;
      const row = {
        id: a.id ?? null, tag: e.tag, ref: `${file.rel}:${e.line}`, track: num(a["data-track-index"]), start: round(start), duration: round(duration ?? (end != null && start != null ? end - start : null)), end: round(end),
        abs: start != null ? [round(offset + start), end != null ? round(offset + end) : null] : null, in: hostId ?? null,
        ...(a.src ? { src: a.src } : {}), ...(a["data-composition-src"] ? { compositionSrc: a["data-composition-src"] } : {}), ...(a["data-track-kind"] ? { kind: a["data-track-kind"] } : {}),
        ...("data-start" in a && start == null ? { startRaw: a["data-start"] } : {}),
        ...(e.tag === "audio" && !a.id ? { warn: "audio without id is left out of the mix" } : {}),
      };
      rows.push(row);
      const src = a["data-composition-src"];
      if (src && depthLeft > 0) {
        const sub = path.resolve(dir, src);
        const f = readHtml(dir, sub, cache);
        if (!f) { row.warn = `sub-composition file ${src} is missing`; continue; }
        const r = rootOf(f);
        if (r && !seen.has(sub + "@" + a["data-composition-id"])) {
          seen.add(sub + "@" + a["data-composition-id"]);
          comps.push(describeRoot(f, r, { hostedBy: a.id ?? a["data-composition-id"] ?? null, mountedAt: start != null ? round(offset + start) : null, mountedFor: row.duration }));
        }
        clipsOf(dir, f, offset + (start ?? 0), a.id ?? a["data-composition-id"] ?? src, depthLeft - 1, cache, rows, comps, seen);
      }
    }
  }

  function assetsOf(dir, files) {
    const out = [], seen = new Set();
    const add = (file, line, ref, kind) => {
      ref = String(ref).trim();
      if (!ref || /^(data:|blob:|#|javascript:|\{\{|\$\{|mailto:)/i.test(ref)) return;
      const key = `${ref}|${file.rel}`;
      if (seen.has(key)) return;
      seen.add(key);
      const remote = /^(https?:)?\/\//i.test(ref);
      if (remote) { out.push({ ref: clip(ref, 120), kind, at: `${file.rel}:${line}`, remote: true }); return; }
      const clean = ref.split(/[?#]/)[0];
      const cands = [path.resolve(dir, clean), path.resolve(path.dirname(file.abs), clean)];
      const hit = cands.find((c) => exists(c) && !isDir(c));
      const st = hit ? stat(hit) : null;
      out.push({ ref: clean, kind, at: `${file.rel}:${line}`, exists: !!hit, ...(st ? { bytes: st.size } : { checked: cands[0].startsWith(dir) ? path.relative(dir, cands[0]) : cands[0] }) });
    };
    for (const f of files) {
      for (const e of f.els) {
        const a = e.attrs;
        if (a.src && e.tag !== "script") add(f, e.line, a.src, e.tag);
        else if (a.src) add(f, e.line, a.src, "script");
        if (a.poster) add(f, e.line, a.poster, "poster");
        if (a["data-src"]) add(f, e.line, a["data-src"], "data-src");
        if (e.tag === "link" && a.href && /stylesheet|icon|preload/i.test(a.rel ?? "")) add(f, e.line, a.href, "link");
        if (a.style) for (const u of a.style.matchAll(/url\(\s*["']?([^)"']+)/g)) add(f, e.line, u[1], "css-url");
      }
      for (const u of f.text.matchAll(/url\(\s*["']?([^)"']+?)["']?\s*\)/g)) add(f, f.lineAt(u.index), u[1], /font-face/.test(f.text.slice(Math.max(0, u.index - 200), u.index)) ? "font" : "css-url");
    }
    return out;
  }

  // ------------------------------------------------------------------ state kept by the CLI

  function stateOf(dir, name) {
    const hf = path.join(dir, ".hyperframes");
    const st = readJson(path.join(hf, "video-state.json"));
    const out = { dir: exists(hf) ? ".hyperframes" : null, videoState: !!st };
    if (!st) return out;
    const cur = st.currentRevision ?? null;
    const revs = Object.entries(st.revisions ?? {}).map(([id, r]) => ({ id, at: r.endedAt ?? r.startedAt, actor: r.actor?.name ?? r.actor?.kind, label: r.label, files: Object.keys(r.files ?? {}) })).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
    const lastRev = revs.find((r) => r.id === cur) ?? revs[revs.length - 1];
    out.currentRevision = cur?.slice(0, 8) ?? null;
    out.pendingChanges = !!st.pendingChanges;
    out.revisions = revs.length;
    out.lastRevision = lastRev ? { id: lastRev.id.slice(0, 8), at: localTime(lastRev.at), actor: lastRev.actor, label: lastRev.label, files: lastRev.files.slice(0, 8) } : null;
    out.historyId = st.historyId ?? null;
    const hist = st.historyId ? path.join(process.env.HOME ?? "", ".cache/hyperframes/history", st.historyId) : null;
    out.historyFolder = hist ? { path: hist.replace(process.env.HOME ?? "\0", "~"), exists: exists(hist) } : null;
    // render
    const rl = st.renders?.latest;
    if (rl) {
      let rst = rl.output ? stat(rl.output) : null, foundAt = null;
      // The state keeps absolute paths: after the project folder moves, the file is beside the new folder.
      if (!rst && rl.output) for (const b of [dir, path.join(dir, "renders"), path.join(path.dirname(dir), "renders")]) { const c = path.join(b, path.basename(rl.output)); if (stat(c)) { rst = stat(c); foundAt = c; break; } }
      out.render = { status: rl.status, at: localTime(rl.completedAt), output: rl.output, exists: !!rst, ...(foundAt ? { foundAt, note: "the state records another path for this file; the project folder has moved" } : {}), ...(rst ? { bytes: rst.size, fileModified: localTime(rst.mtimeMs) } : {}), revision: rl.revision?.slice(0, 8) ?? null, ofCurrentSource: rl.revision != null && rl.revision === cur };
    }
    // checks
    const cl = st.checks?.latest;
    if (cl) {
      const runs = Object.entries(st.checks?.revisions ?? {}).flatMap(([rev, list]) => (list ?? []).map((c) => ({ ...c, revision: c.revision ?? rev })));
      const meta = runs.find((c) => c.id === cl.id);
      out.check = { id: cl.id, revision: cl.revision?.slice(0, 8) ?? null, ofCurrentSource: cl.revision != null && cl.revision === cur, ok: meta?.metadata?.ok ?? null, at: localTime(meta?.createdAt), report: path.join(hf, "artifacts", "checks", `${cl.id}.json`) };
      out.checkRuns = runs.length;
    }
    const snaps = [...(st.snapshots?.unversioned ?? []), ...Object.values(st.snapshots?.revisions ?? {}).flat()];
    out.snapshots = { count: snaps.length, latest: st.snapshots?.latest?.id ?? null };
    out._snaps = snaps;
    out._runs = Object.entries(st.checks?.revisions ?? {}).flatMap(([rev, list]) => (list ?? []).map((c) => ({ id: c.id, revision: (c.revision ?? rev).slice(0, 8), at: c.createdAt, ok: c.metadata?.ok })));
    return out;
  }

  // The most recent check report on disk, from the state, the cache or the artifacts folder.
  function lastReport(dir, st, run) {
    const hf = path.join(dir, ".hyperframes");
    if (run && run !== "latest") {
      const folder = path.join(hf, "artifacts", "checks");
      const all = ls(folder).filter((e) => e.name.endsWith(".json")).map((e) => ({ id: e.name.replace(/\.json$/, ""), m: stat(path.join(folder, e.name))?.mtimeMs ?? 0 })).sort((a, b) => b.m - a.m);
      const pick = run === "failed" ? all.find((x) => readJson(path.join(folder, x.id + ".json"))?.ok === false) : all.find((x) => x.id.startsWith(run));
      if (!pick) return { none: run === "failed" ? "no stored check run failed" : `no stored check run starts with ${run}` };
      return { id: pick.id, report: readJson(path.join(folder, pick.id + ".json")), at: pick.m, from: run === "failed" ? "newest failed run in artifacts/checks" : `run ${run} in artifacts/checks` };
    }
    if (st?.check?.id) { const j = readJson(path.join(hf, "artifacts", "checks", `${st.check.id}.json`)); if (j) return { id: st.check.id, report: j, from: "video-state latest" }; }
    const folder = path.join(hf, "artifacts", "checks");
    const newest = ls(folder).filter((e) => e.name.endsWith(".json")).map((e) => ({ e, m: stat(path.join(folder, e.name))?.mtimeMs ?? 0 })).sort((a, b) => b.m - a.m)[0];
    if (newest) { const j = readJson(path.join(folder, newest.e.name)); if (j) return { id: newest.e.name.replace(/\.json$/, ""), report: j, from: "newest file in artifacts/checks" }; }
    const c = readJson(path.join(hf, "cache", "check.json"));
    if (c?.report) return { id: null, report: c.report, at: c.at, from: "cache/check.json" };
    return null;
  }

  // A report names its source files as absolute paths of where the project was when it ran: show them relative to the project now.
  function localFile(dir, f) {
    if (!path.isAbsolute(f)) return f;
    if (f.startsWith(dir + path.sep)) return path.relative(dir, f);
    const marker = `${path.sep}${path.basename(dir)}${path.sep}`;
    const i = f.lastIndexOf(marker);
    return i >= 0 ? f.slice(i + marker.length) : path.basename(f);
  }

  const SECTIONS = ["lint", "runtime", "layout", "motion", "contrast", "craft", "audio"];
  function summarise(report) {
    const sections = {};
    const tally = {};
    for (const s of SECTIONS) {
      const v = report[s];
      if (!v) continue;
      tally[s] = { errors: v.errorCount ?? 0, warnings: v.warningCount ?? 0, info: v.infoCount ?? 0 };
      const t = tally[s];
      sections[s] = [t.errors && `${t.errors} error${t.errors > 1 ? "s" : ""}`, t.warnings && `${t.warnings} warning${t.warnings > 1 ? "s" : ""}`, t.info && `${t.info} info`].filter(Boolean).join(", ") || "clean";
    }
    const count = (k) => Object.values(tally).reduce((a, v) => a + v[k], 0);
    const samples = report.layout?.samples?.length ?? null;
    const notClean = Object.entries(sections).filter(([, v]) => v !== "clean").map(([k, v]) => `${k} ${v}`).join("; ");
    return { ok: report.ok, errors: count("errors"), warnings: count("warnings"), info: count("info"), sections: notClean || "all clean", layoutSamples: samples, contrast: report.contrast?.enabled ? `${report.contrast.passed ?? "?"}/${report.contrast.checked ?? "?"} text checks passed` : null,
      ...(report.strict ? { strict: true } : {}),
      ...(samples === 0 || report.browserSkipped ? { note: "no browser audit ran (0 samples): a lint error stops the layout and contrast audits, so this is not a pass" } : {}) };
  }

  // ------------------------------------------------------------------ public

  function renderFiles(dir, name, ids) {
    const cands = new Set();
    for (const base of [dir, path.join(dir, "renders"), path.join(path.dirname(dir), "renders")]) for (const e of ls(base)) if (e.isFile() && MEDIA_EXT.test(e.name)) {
      const stem = e.name.replace(/\.[^.]+$/, "").replace(/\.poster$/, "");
      if (ids.some((x) => x && (stem === x || stem.startsWith(x + "-") || stem.startsWith(x + "."))) ) cands.add(path.join(base, e.name));
    }
    return [...cands].map((p) => { const s = stat(p); return { file: p, bytes: s.size, modified: localTime(s.mtimeMs), _m: s.mtimeMs }; }).sort((a, b) => b._m - a._m);
  }

  function sourceMtime(dir) {
    let m = 0;
    const files = [path.join(dir, "index.html"), ...walk(path.join(dir, "compositions"), { depth: 3, file: (p) => /\.(html|css|js)$/.test(p) }), ...walk(path.join(dir, "assets"), { depth: 3 })];
    for (const f of files) m = Math.max(m, stat(f)?.mtimeMs ?? 0);
    return m || null;
  }

  const checkText = (ok, e, w, atText, current) => `${ok ? "passed" : "failed"}, ${e} error${e === 1 ? "" : "s"}, ${w} warning${w === 1 ? "" : "s"}, ${atText ?? "time unknown"}${current === false ? ", of an earlier source" : ""}`;
  const renderText = (r) => `${r.status} ${r.at}, file ${r.exists ? "exists" : "missing"}${r.ofCurrentSource === false ? ", of an earlier source" : ""}`;

  function summary(dir, base) {
    const p = probe(dir) ?? {};
    const meta = readJson(path.join(dir, "meta.json"));
    const pkg = readJson(path.join(dir, "package.json"));
    const name = meta?.name ?? pkg?.name ?? path.basename(dir);
    const cache = new Map();
    const idx = readHtml(dir, path.join(dir, "index.html"), cache);
    const root = idx && rootOf(idx);
    const st = stateOf(dir, name);
    const lr = lastReport(dir, st);
    const sum = lr ? summarise(lr.report) : null;
    const pin = /hyperframes@([\w.\-]+)/.exec(JSON.stringify(pkg?.scripts ?? {}))?.[1] ?? null;
    const rf = renderFiles(dir, name, [name, meta?.id, st.render?.output ? path.basename(st.render.output).replace(/\.[^.]+$/, "") : null]);
    const srcM = sourceMtime(dir);
    const a = root?.attrs;
    return {
      name, dir: path.relative(base ?? process.cwd(), dir) || ".", files: p.hasIndex ?? false,
      ...(root ? { length: `${num(a["data-duration"]) ?? "?"} s, ${a["data-width"] ?? "?"}x${a["data-height"] ?? "?"}${a["data-fps"] ? `, ${a["data-fps"]} fps` : ""}` } : {}),
      ...(pin ? { cli: pin } : {}),
      check: sum ? checkText(sum.ok, sum.errors, sum.warnings, st.check?.at ?? localTime(lr.at), st.check?.ofCurrentSource) : "none stored",
      render: st.render ? renderText(st.render) : rf.length ? `no state; file on disk: ${path.basename(rf[0].file)}` : "none",
      ...(rf[0] && srcM && rf[0]._m < srcM ? { editedAfterRender: true } : {}),
      ...(st.pendingChanges ? { pendingChanges: true } : {}),
      ...(!p.hasIndex ? { note: p.hasState ? "state folder only: the project files are gone" : "no index.html" } : {}),
    };
  }

  function detail(dir, { maxClips = 12, maxAssets = 8 } = {}) {
    const meta = readJson(path.join(dir, "meta.json"));
    const pkg = readJson(path.join(dir, "package.json"));
    const cfg = readJson(path.join(dir, "hyperframes.json"));
    const name = meta?.name ?? pkg?.name ?? path.basename(dir);
    const cache = new Map();
    const files = [];
    const idx = readHtml(dir, path.join(dir, "index.html"), cache);
    const compDir = path.join(dir, cfg?.paths?.blocks ?? "compositions");
    const blockFiles = walk(compDir, { depth: 3, file: (p) => p.endsWith(".html") });
    const comps = [], rows = [];
    if (idx) {
      files.push(idx);
      const r = rootOf(idx);
      if (r) comps.push(describeRoot(idx, r, { role: "root" }));
      clipsOf(dir, idx, 0, null, 3, cache, rows, comps, new Set());
    }
    for (const abs of blockFiles) { const f = readHtml(dir, abs, cache); if (f && !files.includes(f)) files.push(f); }
    const mounted = new Set(rows.map((r) => r.compositionSrc && path.resolve(dir, r.compositionSrc)).filter(Boolean));
    const unmounted = blockFiles.filter((b) => !mounted.has(b)).map((b) => path.relative(dir, b));
    const st = stateOf(dir, name);
    const lr = lastReport(dir, st);
    const reg = regNames();
    const installed = [];
    const compBase = path.join(dir, cfg?.paths?.components ?? "compositions/components");
    for (const abs of [...blockFiles, ...walk(compBase, { depth: 2, file: (p) => p.endsWith(".html") })]) {
      const nm = path.basename(abs, ".html");
      if (reg.has(nm) && !installed.some((x) => x.name === nm)) installed.push({ name: nm, kind: registry.kindOf(nm), file: path.relative(dir, abs), mounted: mounted.has(abs) });
    }
    const assets = assetsOf(dir, files);
    const local = assets.filter((a) => !a.remote), missing = local.filter((a) => a.exists === false), remote = assets.filter((a) => a.remote);
    const rootDur = comps[0]?.duration ?? null;
    const lastEnd = rows.reduce((m, r) => Math.max(m, r.abs?.[1] ?? 0), 0);
    const rf = renderFiles(dir, name, [name, meta?.id, st.render?.output ? path.basename(st.render.output).replace(/\.[^.]+$/, "") : null]);
    const srcM = sourceMtime(dir);
    const pin = /hyperframes@([\w.\-]+)/.exec(JSON.stringify(pkg?.scripts ?? {}))?.[1] ?? null;
    const runs = st._runs ?? [];
    delete st._snaps; delete st._runs;
    const byTag = {};
    for (const r of rows) byTag[r.tag] = (byTag[r.tag] ?? 0) + 1;
    const timeline = rows.filter((r) => r.abs).sort((a, b) => a.abs[0] - b.abs[0]);
    const noId = rows.filter((r) => ["audio", "video"].includes(r.tag) && !r.id).length;
    const sum = lr ? summarise(lr.report) : null;
    const out = {
      name, path: dir, ...(pin ? { pinnedCli: pin } : {}),
      compositions: comps.slice(0, 4).map((c) => ({ id: c.id, file: `${c.file}:${c.line}`, seconds: c.duration, size: `${c.width ?? "?"}x${c.height ?? "?"}`, ...(c.fps ? { fps: c.fps } : {}), ...(c.hostedBy ? { hostedBy: c.hostedBy, at: c.mountedAt } : {}) })),
      ...(comps.length > 4 ? { compositionsCut: comps.length - 4 } : {}),
      ...(unmounted.length ? { unmountedFiles: unmounted.slice(0, 5) } : {}),
      timeline: {
        rootSeconds: rootDur, lastClipEnds: round(lastEnd) || null, clipCount: rows.length, byTag,
        ...(rootDur != null && lastEnd > rootDur ? { note: `a clip ends at ${round(lastEnd)} s, after the root's data-duration ${rootDur} s: the overrun is cut` } : {}),
        ...(noId ? { audioOrVideoWithoutId: noId } : {}),
        clips: timeline.slice(0, maxClips).map((r) => ({ id: r.id, ref: r.ref, track: r.track, abs: r.abs, ...(r.in ? { in: r.in } : {}), ...(r.src ? { src: r.src } : {}), ...(r.compositionSrc ? { compositionSrc: r.compositionSrc } : {}), ...(r.warn ? { warn: r.warn } : {}) })),
      },
      assets: { local: local.length, remote: remote.length, missing: missing.length, ...(missing.length ? { missingFiles: missing.slice(0, 8).map((m) => `${m.ref} (${m.at})`) } : {}), list: local.filter((a) => a.exists !== false).slice(0, maxAssets).map((a) => `${a.ref} ${a.bytes ?? "?"} B (${a.kind})`), ...(remote.length ? { remote: remote.slice(0, 3).map((r) => r.ref) } : {}) },
      ...(installed.length ? { registryItems: installed } : { registryItems: "none installed" }),
      state: st.videoState ? {
        revision: st.currentRevision, pendingChanges: st.pendingChanges, revisions: st.revisions, lastEdit: st.lastRevision ? `${st.lastRevision.at} by ${st.lastRevision.actor}: ${st.lastRevision.files.join(", ")}` : null,
        check: st.check ? `${st.check.ok ? "passed" : "failed"} ${st.check.at}, ${st.check.ofCurrentSource ? "of the current source" : "of an earlier source"} (${st.checkRuns} runs stored)` : "none",
        render: st.render ? `${renderText(st.render)}; ${st.render.foundAt ? `the state names ${st.render.output}, the file is at ${st.render.foundAt}` : `file ${st.render.output}`}` : "none recorded",
        snapshots: st.snapshots.count, history: st.historyFolder ? `${st.historyFolder.path} (${st.historyFolder.exists ? "exists" : "missing"})` : null,
      } : { note: st.dir ? ".hyperframes has no video-state.json" : "no .hyperframes folder: never checked or rendered by the CLI" },
      lastCheck: sum ? { errors: sum.errors, warnings: sum.warnings, info: sum.info, sections: sum.sections, layoutSamples: sum.layoutSamples, ...(sum.note ? { note: sum.note } : {}), failedRuns: runs.filter((r) => r.ok === false).map((r) => `${r.id.slice(0, 8)} ${localTime(r.at)}`) } : null,
      renderFiles: rf.slice(0, 3).map((r) => `${r.file} ${r.bytes} B ${r.modified}`),
      ...(rf[0] && srcM && rf[0]._m < srcM ? { editedAfterRender: true } : {}),
    };
    return fit(out, ["timeline.clips", "assets.list", "renderFiles"], 3800);
  }

  // ------------------------------------------------------------------ checks

  function groupsOf(dir, report, st, { limit = 12 } = {}) {
    const groups = new Map();
    const snaps = st?._snaps ?? [];
    for (const s of SECTIONS) {
      for (const f of report[s]?.findings ?? []) {
        const key = `${f.code}|${f.severity}`;
        const g = groups.get(key) ?? { code: f.code, severity: f.severity, section: s, count: 0, times: new Set(), selectors: new Set(), message: f.message, fix: f.fixHint ?? null, file: f.sourceFile ? localFile(dir, f.sourceFile) : null, suggestedColor: f.suggestedColor ?? null };
        g.count++;
        if (f.time != null) g.times.add(round(f.time));
        if (f.selector) g.selectors.add(f.selector);
        groups.set(key, g);
      }
    }
    const sev = { error: 0, warning: 1, info: 2 };
    return [...groups.values()].sort((a, b) => (sev[a.severity] ?? 3) - (sev[b.severity] ?? 3) || b.count - a.count).slice(0, limit).map((g) => {
      const times = [...g.times].sort((a, b) => a - b);
      const frame = times.length ? snaps.find((s) => s.image && Math.abs((s.time ?? -9) - times[0]) <= 0.6)?.image ?? null : null;
      const sels = [...g.selectors];
      return { code: g.code, severity: g.severity, section: g.section, count: g.count, ...(times.length ? { times: times.slice(0, 6) } : {}), element: sels[0] ? sels[0] + (sels.length > 1 ? ` (+${sels.length - 1} more)` : "") : null, message: clip(g.message, 170), ...(g.fix ? { fix: clip(g.fix, 170) } : {}), ...(g.file ? { file: g.file } : {}), ...(g.suggestedColor ? { suggestedColor: g.suggestedColor } : {}), ...(frame ? { frameImage: frame } : {}) };
    });
  }

  // Where a rule is defined in the plugin's source (a different release from the CLI that wrote the report, so a pointer, not proof).
  let ruleFiles = null;
  function ruleSource(code, pluginRoot) {
    if (!pluginRoot) return null;
    if (!ruleFiles) {
      ruleFiles = [];
      for (const sub of ["packages/lint/src", "packages/cli/src", "packages/core/src"]) for (const p of walk(path.join(pluginRoot, sub), { depth: 6, file: (q, n) => /\.(ts|js)$/.test(n) && !/\.test\./.test(n) })) ruleFiles.push({ p, t: rd(p) ?? "" });
    }
    for (const f of ruleFiles) {
      const i = f.t.indexOf(`"${code}"`);
      if (i >= 0) return `${f.p.replace(process.env.HOME ?? "\0", "~")}:${f.t.slice(0, i).split("\n").length}`;
    }
    return null;
  }

  function checks(dir, { limit = 12, pluginRoot, run } = {}) {
    const meta = readJson(path.join(dir, "meta.json"));
    const pkg = readJson(path.join(dir, "package.json"));
    const name = meta?.name ?? pkg?.name ?? path.basename(dir);
    const st = stateOf(dir, name);
    const lr = lastReport(dir, st, run);
    if (lr?.none) return { name, path: dir, report: null, note: lr.none, runs: (st._runs ?? []).map((r) => ({ id: r.id.slice(0, 8), revision: r.revision, at: localTime(r.at), ok: r.ok })).slice(-6) };
    if (!lr) return { name, path: dir, lastCheck: null, note: st.dir ? "no check report in .hyperframes" : "no .hyperframes folder: nothing has been checked here" };
    const sum = summarise(lr.report);
    const groups = groupsOf(dir, lr.report, st, { limit }).map((g) => {
      const sec = skills.search(g.code, { max: 1 }).results[0];
      const body = sec ? skills.section(sec.ref, { max: 400 }) : null;
      const hit = body?.text.split("\n").find((l) => l.includes(g.code));
      const explainedAt = hit ? `${sec.ref.replace(/:\d+$/, "")}:${hit.slice(0, hit.indexOf(":"))} (${sec.heading.split(" > ").pop()})` : null;
      return { ...g, ...(explainedAt ? { explainedAt } : {}), ...(ruleSource(g.code, pluginRoot) ? { ruleSource: ruleSource(g.code, pluginRoot) } : {}) };
    });
    const rr = (st._runs ?? []).find((r) => lr.id && r.id === lr.id);
    const rev = rr?.revision ?? (lr.from.startsWith("video-state") ? st.check?.revision : null) ?? null;
    const out = {
      name, report: lr.id ? `.hyperframes/artifacts/checks/${lr.id}.json` : lr.from, at: lr.from.startsWith("video-state") ? st.check?.at : localTime(lr.at),
      ofCurrentSource: rev ? rev === st.currentRevision : null, ...(rev ? {} : { revisionNote: "this run is not in video-state.json, so which source it checked is unknown" }),
      ok: sum.ok, errors: sum.errors, warnings: sum.warnings, info: sum.info, sections: sum.sections, layoutSamples: sum.layoutSamples, contrast: sum.contrast, ...(sum.note ? { note: sum.note } : {}),
      findings: groups,
      runs: (st._runs ?? []).map((r) => `${r.id.slice(0, 8)} ${r.ok ? "passed" : "FAILED"} ${localTime(r.at)} (source ${r.revision})`).slice(-5),
    };
    return fit(out, ["findings", "runs"], 3800);
  }

  return { probe, find, resolveDir, summary, detail, checks, parseHtml };
}
