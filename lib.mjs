// Small helpers shared by the kit's modules: paths, text, words, time.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const HOME = os.homedir();
export const expand = (p) => (p && p.startsWith("~") ? path.join(HOME, p.slice(1)) : p);
export const tilde = (p) => (p.startsWith(HOME + path.sep) ? "~" + p.slice(HOME.length) : p);
export const clip = (s, n = 160) => (String(s ?? "").length > n ? String(s).slice(0, n - 1).trimEnd() + "…" : String(s ?? ""));
export const rd = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return null; } };
export const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
export const stat = (p) => { try { return fs.statSync(p); } catch { return null; } };
export const isDir = (p) => !!stat(p)?.isDirectory();
export const exists = (p) => fs.existsSync(p);
export const ls = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }); } catch { return []; } };

// Files that can hold credentials are never read.
export const SECRET = /(^|\/)(\.env[^/]*|[^/]*(credential|secret|token)[^/]*|[^/]*\.(pem|key)|id_(rsa|ed25519)[^/]*|auth\.json|\.npmrc|\.netrc)$/i;

let ZONE; // an IANA time zone name (the HF_TIMEZONE setting); undefined is the machine's own zone
export const setTimeZone = (z) => { ZONE = z || undefined; };

/** The local time (the HF_TIMEZONE zone, else the machine's) for an epoch in ms or an ISO string, with the zone's abbreviation. */
export function localTime(t) {
  if (t == null) return null;
  const d = new Date(typeof t === "number" && t < 1e11 ? t * 1000 : t);
  if (Number.isNaN(d.getTime())) return null;
  let tz = ZONE;
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { tz = undefined; }
  const f = new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);
  const abbr = new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "short" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "";
  return `${f} ${abbr}`.trim();
}

const STOP = new Set("a an the of to in on for and or is are was were be been it its this that these those with as at by from how do does did what which why can could should would i we you my our your me not no any into about use using used get make made want need add must also just like way so if then than there here when where who whom".split(" "));
export const stem = (w) => (w.length > 5 && /(ing|ed)$/.test(w) ? w.replace(/(ing|ed)$/, "") : w.length > 4 && w.endsWith("es") && !/(ses|ces|ges)$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
/** Lower-case words with stop words removed; keeps snake_case codes whole and also yields their parts. */
export function tokens(s, { keepStop = false } = {}) {
  const out = [];
  for (const w of String(s ?? "").toLowerCase().match(/[a-z0-9][a-z0-9_]*/g) ?? []) {
    if (!keepStop && (STOP.has(w) || w.length < 2)) continue;
    out.push(stem(w));
    if (w.includes("_")) for (const p of w.split("_")) if (p.length > 2 && !STOP.has(p)) out.push(stem(p));
  }
  return out;
}

/** Run an async function over items, `n` at a time. */
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

export function walk(dir, { depth = 6, cap = 20000, skip = new Set(), file = () => true, dirOk = () => true } = {}) {
  const out = [];
  (function go(d, n) {
    for (const e of ls(d)) {
      if (out.length >= cap) return;
      const p = path.join(d, e.name);
      let isD = e.isDirectory();
      if (e.isSymbolicLink()) isD = isDir(p);
      if (isD) { if (!skip.has(e.name) && n < depth && dirOk(p, e.name)) go(p, n + 1); }
      else if (file(p, e.name)) out.push(p);
    }
  })(dir, 0);
  return out;
}

/** The size of a value as the REPL prints it (JSON, one space of indent). A shot's output is clipped at 4000 characters. */
export const printed = (v) => JSON.stringify(v, null, 1).length;

const at = (obj, path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
/** Drop rows from the end of the longest of the lists at `paths` until the printed value fits `limit`; says in `cut` how many were dropped. */
export function fit(obj, paths, limit = 3700) {
  let cut = 0;
  while (printed(obj) > limit) {
    const lists = paths.map((p) => at(obj, p)).filter((l) => Array.isArray(l) && l.length > 1).sort((a, b) => b.length - a.length);
    if (!lists.length) break;
    lists[0].pop();
    cut++;
  }
  if (cut) obj.cut = (obj.cut ?? 0) + cut;
  return obj;
}
