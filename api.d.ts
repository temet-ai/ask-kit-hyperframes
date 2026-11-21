interface SectionHit {
  ref: string;       // path:line of the heading, for example hyperframes-cli/references/lint-validate-inspect.md:28 (shown with its folder)
  skill: string;     // hyperframes, hyperframes-core, hyperframes-cli, hyperframes-animation, hyperframes-audio, media-use, general-video ...
  source: "user" | "plugin"; // "user": the person's own skill in SKILLS_DIR (default ~/.claude/skills) (used ahead of the plugin's skill of the same name); "plugin": the installed hyperframes plugin
  heading: string;   // heading trail, "Parent > Child"
  lines: number;     // how long the section is
  opening: string[]; // its first two lines
  matchedLines?: string[]; // "N: text": a line inside the section that holds the query's words (N is its line number in the same file)
  score?: number;
}
interface Clip { id: string | null; tag: string; ref: string; track: number | null; start: number | null; duration: number | null; end: number | null; abs: [number, number | null] | null; in: string | null; src?: string; compositionSrc?: string; kind?: string; warn?: string }
interface Finding { code: string; severity: "error" | "warning" | "info"; section: "lint" | "runtime" | "layout" | "motion" | "contrast" | "craft" | "audio"; count: number; times?: number[]; selectors: string[]; message: string; fix?: string; file?: string; suggestedColor?: string; frameImage?: string; explainedAt?: string; ruleSource?: string }
interface CliResult { command: string; kind: "read" | "validate" | "change"; cwd: string; ok: boolean; code: number; ms: number; timedOut?: boolean; wrote?: string; json?: any; stdout?: string; stderr?: string }

declare const hf: {
  root: string;   // the folder projects are looked for in (HF_REPO)

  // Where everything is read from: the user skills folder, the plugin version, the registry size, the CLI (or that it is missing) and the skills with their file and section counts.
  where(): { userSkillsDir: string; plugin: { version: string; root: string; found: string } | null; registry: { blocks: number; components: number; examples: number }; cli: { installed: boolean; bin?: string; from?: string; version?: string; note?: string }; skills: { name: string; from: string; entry: string; files: number; sections: number; description: string }[] };
  skills(): { name: string; from: string; entry: string; files: number; sections: number; description: string }[];
  // Drop rows from the end of the longest of the lists at the dotted `paths` until the printed value fits `limit` characters (a script's output is clipped at 4000); `cut` counts the rows dropped.
  fit<T>(obj: T, paths: string[], limit?: number): T;

  // ---- the skills (read from disk at run time; never returns a whole skill)

  // Sections that answer a how-to question, ranked, with path:line, opening lines and the lines that matched. The user's own skill comes ahead of the plugin's skill of the same name; the other
  // workflow skills repeat some files word for word, and a repeated section is shown once. A snake_case check code in the query ranks the sections that name it first. max default 5.
  search(q: string, o?: { skill?: string; max?: number; matches?: number }): { query: string; searchedFor: string[]; sections: number; found: number; results: SectionHit[] };
  // One section's text with its sub-sections by the ref a search printed (any line inside the section works), cut at max lines (default 90); `cut` says how many were left out. Lines are numbered.
  section(ref: string, o?: { max?: number }): { ref: string; skill: string; source?: string; heading: string; from: number; to: number; cut: number; total?: number; text: string };
  // The first section of a skill whose heading holds every word, or null. hf.find("hyperframes-cli", "edit the timeline")
  find(skill: string, ...words: string[]): SectionHit | null;
  // Which skill owns a kind of video or job: the matching rows of the entry skills' routing tables (plugin priority table, domain table, the user skill's "What to read"), skills whose descriptions match, and the ambiguity notes.
  route(q: string, o?: { max?: number }): { query: string; routing: { priority: number | null; ref: string; source: string; under: string; request: string; goesTo: string }[]; skillsByDescription: { skill: string; source: string; ref: string; description: string; score: number }[]; notes: { ref: string; text: string }[] };

  // ---- the registry (the plugin's copy of registry/blocks, components and examples; no network)

  // Items matching a named visual or effect. A block is a scene mounted with data-composition-src; a component is merged into a scene; an example is a whole project (hyperframes init --example).
  blocks(q: string, o?: { type?: "block" | "component" | "example"; tag?: string; max?: number }): { query: string; searchedFor: string[]; catalog: { blocks: number; components: number; examples: number; from: string | null }; found: number; results: { name: string; kind: string; does: string; tags: string[]; size?: string; seconds?: number; variables?: string[]; add: string; installsAt?: string }[] };
  block(name: string): { name: string; kind: string; does: string; tags: string[]; add: string; installsAt?: string } | null;

  // ---- projects (read from files; nothing is run or written)

  // Project folders under a folder (default HF_REPO): one with hyperframes.json, .hyperframes/video-state.json, or an index.html with data-composition-id.
  findProjects(dir?: string, o?: { depth?: number; max?: number }): string[];
  // One summary row per project: root length and size, last check, last render, whether the source changed after the render. Times are in the HF_TIMEZONE zone, else the machine's.
  projects(dir?: string, o?: { depth?: number; max?: number }): { searched: string; found: number; projects: any[] };
  // One project in detail: compositions, clips with absolute times, assets with exists true/false, registry items installed, the CLI's state, check runs, renders. `p` may be the project folder, or a folder holding exactly one.
  project(p?: string, o?: { maxClips?: number; maxAssets?: number }): any;
  // The last check report of a project, grouped by rule (see Finding). run: "latest" (default), "failed" (the newest stored failing run) or the start of a run id.
  checks(p?: string, o?: { run?: string; limit?: number }): { name: string; path: string; report: string | null; at?: string; revision?: string | null; ofCurrentSource?: boolean | null; ok?: boolean; errors?: number; warnings?: number; info?: number; sections?: Record<string, string>; layoutSamples?: number | null; contrast?: string | null; note?: string; findings?: Finding[]; runs?: { id: string; revision: string; at: string; ok: boolean }[] };

  // ---- the CLI (only when it is installed: the project's node_modules, PATH or npm's npx cache; nothing is installed)

  // Where the CLI was found and its version.
  cliInfo(dir?: string): { installed: boolean; bin?: string; from?: string; version?: string; note?: string };
  // Run `hyperframes <args>` in a project folder (o.dir, default HF_REPO), no shell, with a timeout and with telemetry and update checks off.
  //   reads, always: info, compositions, timeline (no edit verb), docs, lint, catalog, doctor, history (no begin, end or undo), --version. Add --json for the JSON form.
  //   check and snapshot: allowed in a question. They write reports and images into the project's own .hyperframes folder (and the CLI's history store under ~/.cache/hyperframes) and nothing else.
  //   changing, only when the ask may change things: render, init, add, capture, timeline move|trim|split|set|duplicate|delete|apply|undo|ids, history begin|end|undo, media-treatment, tts, transcribe, beats, normalize-audio, remove-background, compare, clean.
  //   never: preview and present (servers that never end), share, publish, cloud, lambda, cloudrun, auth, feedback, events, telemetry, upgrade, skills, open, usage.
  // A render takes minutes: pass timeoutMs (default 900000 for a changing command, 300000 for check, 180000 for a read).
  cli(args: string[], o?: { dir?: string; timeoutMs?: number }): Promise<CliResult>;
};

// repo: the folder source over the repository (rg, sg, read, files, git, and when the ask may change things write, edit, run). Use it to read a composition file at the line a check names and, when asked to change something, to edit it.
