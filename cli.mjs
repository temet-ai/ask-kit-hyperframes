// The hyperframes CLI: where it is, which of its commands only read, which write only the project's own
// .hyperframes folder, and which change the project, render or reach a service. No shell; every call has a timeout.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { HOME, clip, exists, expand, isDir, ls, readJson, stat } from "./lib.mjs";

const READ = new Set(["info", "compositions", "docs", "lint", "catalog", "doctor", "help", "version", "--version", "-v", "--help", "-h", "keyframes-help"]);
// check and snapshot write reports and images into the project's own .hyperframes folder and nothing else.
const VALIDATE = new Set(["check", "snapshot"]);
const TIMELINE_EDITS = new Set(["move", "trim", "split", "set", "duplicate", "delete", "apply", "undo", "ids"]);
// Long-running servers, interactive prompts and commands that reach an account or a hosted service.
const NEVER = {
  preview: "starts a server that never ends here; give the person the command (`npx hyperframes preview`) to run themselves",
  play: "opens a player and waits", present: "starts a server that never ends here", open: "opens the desktop app",
  share: "publishes the project to a hosted service", publish: "publishes the project to a hosted service",
  cloud: "uses a hosted render service and the person's account", lambda: "uses the person's AWS account", cloudrun: "uses the person's GCP account",
  auth: "handles credentials", feedback: "sends a report to the vendor", events: "sends telemetry", telemetry: "changes the telemetry setting",
  upgrade: "changes the installed CLI or the project's pin", skills: "installs or updates skills (the plugin manager owns them)", benchmark: "runs a long benchmark", usage: "reads the person's plan from their account", "catch-up": "belongs to the desktop app's flow",
};

export function classify(args) {
  const a = args.map(String);
  const sub = a.find((x) => !x.startsWith("-")) ?? a[0] ?? "";
  if (!sub) return { kind: "none" };
  if (NEVER[sub]) return { kind: "never", sub, why: NEVER[sub] };
  if (a.includes("--human-friendly")) return { kind: "never", sub, why: "opens an interactive picker that waits for a person" };
  if (sub === "timeline") { const verb = a[a.indexOf("timeline") + 1]; return TIMELINE_EDITS.has(verb) ? { kind: "change", sub: `timeline ${verb}` } : { kind: "read", sub }; }
  if (sub === "history") { const verb = a[a.indexOf("history") + 1]; return ["begin", "end", "undo"].includes(verb) ? { kind: "change", sub: `history ${verb}` } : { kind: "read", sub }; }
  if (READ.has(sub)) return { kind: "read", sub };
  if (VALIDATE.has(sub)) return { kind: "validate", sub };
  return { kind: "change", sub };
}

/** Where a runnable hyperframes lives: a setting, the project's node_modules, PATH, then npm's own npx cache. Never installs. */
export function findBin(setting, projectDir) {
  const tried = [];
  const ok = (p, from) => (p && exists(p) ? { bin: p, from } : (tried.push(p), null));
  const env = process.env.HYPERFRAMES_BIN || setting;
  if (env) { const r = ok(path.resolve(expand(env)), "HF_BIN setting"); if (r) return r; }
  if (projectDir) { const r = ok(path.join(projectDir, "node_modules", ".bin", "hyperframes"), "the project's node_modules"); if (r) return r; }
  for (const d of (process.env.PATH ?? "").split(path.delimiter)) if (d) { const r = ok(path.join(d, "hyperframes"), "PATH"); if (r) return r; }
  const cache = path.join(HOME, ".npm", "_npx");
  const hits = ls(cache).filter((e) => e.isDirectory()).map((e) => path.join(cache, e.name, "node_modules", ".bin", "hyperframes")).filter((p) => exists(p))
    .map((p) => ({ p, v: readJson(path.join(p, "..", "..", "hyperframes", "package.json"))?.version ?? "0", m: stat(p)?.mtimeMs ?? 0 }));
  const cmp = (x, y) => x.split(".").map(Number).reduce((r, n, i) => r || n - (Number(y.split(".")[i]) || 0), 0);
  hits.sort((a, b) => cmp(b.v, a.v) || b.m - a.m);
  if (hits[0]) return { bin: hits[0].p, from: `npm's npx cache (hyperframes ${hits[0].v})` };
  return null;
}

// What reaches the CLI: no credentials, no telemetry, no update check, no prompts.
function childEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|COOKIE/i.test(k) && !/^(ASK_KIT_|CLAUDE)/.test(k)) env[k] = v;
  return { ...env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1", HYPERFRAMES_NO_UPDATE_CHECK: "1", HYPERFRAMES_NO_AUTO_INSTALL: "1", CI: "1", NO_COLOR: "1", FORCE_COLOR: "0" };
}

const notInThisAsk = (what) => {
  throw new Error(`not in this ask: ${what} changes things, and the caller did not ask for a change (act: true), so nothing was done. Answer what you can, and say that this needs \`ask\` with act: true. Do not look for another way to do it.`);
};

export function createCli({ binSetting, act }) {
  const bin = (dir) => findBin(binSetting, dir);

  function info(dir) {
    const b = bin(dir);
    if (!b) return { installed: false, note: "no hyperframes found (setting HF_BIN, the project's node_modules, PATH, npm's npx cache); the kit's file-based calls still work" };
    const v = readJson(path.join(b.bin, "..", "..", "hyperframes", "package.json"))?.version ?? null;
    return { installed: true, bin: b.bin.replace(HOME, "~"), from: b.from, ...(v ? { version: v } : {}) };
  }

  /** Run `hyperframes <args>` in a project folder. */
  function run(args, { dir, timeoutMs } = {}) {
    const a = args.map(String);
    const c = classify(a);
    if (c.kind === "none") throw new Error("no hyperframes command given");
    if (c.kind === "never") throw new Error(`not allowed: hyperframes ${c.sub} ${c.why}`);
    if (c.kind === "change" && !act) notInThisAsk(`hyperframes ${c.sub}`);
    if (!act && c.kind !== "change" && a.some((x) => /^(-o|--output|--out|--out-dir)(=|$)/.test(x))) notInThisAsk(`an output option of hyperframes ${c.sub} (it writes a file)`);
    const cwd = path.resolve(dir || process.cwd());
    if (!isDir(cwd)) throw new Error(`${cwd} is not a folder`);
    const b = bin(cwd);
    if (!b) throw new Error("hyperframes is not installed here (not on PATH, not in the project's node_modules, not in npm's npx cache); install it yourself, or work from the files with hf.project and hf.checks");
    const limit = timeoutMs ?? (c.kind === "change" ? 900_000 : c.sub === "check" ? 300_000 : 180_000);
    const t0 = Date.now();
    return new Promise((resolve) => {
      execFile(b.bin, a, { cwd, timeout: limit, maxBuffer: 64 << 20, encoding: "utf8", env: childEnv(), windowsHide: true }, (err, stdout, stderr) => {
        const out = String(stdout ?? "");
        let json;
        if (a.includes("--json")) { try { json = JSON.parse(out); } catch {} }
        resolve({
          command: `hyperframes ${a.join(" ")}`, kind: c.kind, cwd, ok: !err, code: err ? (typeof err.code === "number" ? err.code : 1) : 0, ms: Date.now() - t0, ...(err?.killed ? { timedOut: true, timeoutMs: limit } : {}),
          ...(c.kind === "validate" ? { wrote: "reports and images in the project's .hyperframes folder only" } : {}),
          ...(json !== undefined ? { json } : { stdout: clip(out.trim(), 12000) }), ...(stderr ? { stderr: clip(String(stderr).split("\n").filter((l) => l.trim() && !/\b\d+\/\d+\s*$/.test(l)).slice(-12).join("\n"), 2500) } : {}),
        });
      });
    });
  }
  return { info, run, classify };
}
