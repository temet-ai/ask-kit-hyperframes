# Recipe: hyperframes kit

## What it answers

How to do something in HyperFrames the way the HyperFrames skills say (the contract, the paused timeline,
adapters, audio, captions, transitions, the CLI, what a check finding means), which skill owns a kind
of video, which registry block fits a named visual, and the state of a HyperFrames project: its
compositions, clips, assets, state files, last check, last render. It runs the CLI's check and
snapshot, and renders, adds blocks and edits compositions when asked.

## What it needs

- `node` 22.13 or newer (the kit is JavaScript).
- Your own HyperFrames skills in `~/.claude/skills` (the default of `SKILLS_DIR`) and the hyperframes plugin (`hyperframes@claude-plugins-official`)
  in `~/.claude/plugins`. Settings `SKILLS_DIR` and `PLUGIN_DIR` override both. A missing part is
  left out, and `hf.where()` says what was found.
- The `hyperframes` command is optional and is never installed by the kit. It is looked for in `HF_BIN`,
  the project's `node_modules/.bin`, PATH and `~/.npm/_npx/*/node_modules/.bin`. `requires` is empty.

## What it reads and runs

- Reads the skill and registry files, a project's `index.html`, `compositions/*.html`,
  `hyperframes.json`, `meta.json`, `package.json`, `.hyperframes/video-state.json`,
  `.hyperframes/cache/check.json` and `.hyperframes/artifacts/checks/*.json`.
- Runs `hyperframes` with `execFile` (no shell), with telemetry and the update check off, in the
  project folder, with a timeout. Reading commands and `check`/`snapshot` run in a question;
  changing commands only when the caller asked for a change; servers, publishing and account
  commands never.

## Rebuild it from an empty folder

`ask-kit.toml` with a `module` source `hf` and a `folder` source `repo` over `HF_REPO` (the git root,
credentials, media and dependencies excluded), `acts` written as prose, and settings `HF_REPO`,
`SKILLS_DIR`, `PLUGIN_DIR`, `HF_BIN`.

Modules: `skills.mjs` indexes every `.md` file of the skill family by heading (user skills first;
the plugin's `SKILL.md` is kept beside the user's of the same name because it holds routing the
user's does not), scores sections by word weight (heading and path count more, a snake_case code
in the query counts most), maps people's words to the skills' words, shows a repeated section once,
and returns path:line. `route` reads the Markdown tables of the entry skill. `registry.mjs` reads
`registry/{blocks,components,examples}/*/registry-item.json`. `project.mjs` parses index.html and
sub-compositions with a small tag parser (line numbers kept), follows `data-composition-src` for
absolute clip times, resolves every `src`, `poster`, `href` and CSS `url()` against the project,
reads `video-state.json` (current revision, latest check and render with their revisions, snapshots)
and the check reports. `cli.mjs` finds the command and classifies each call. `hf.mjs` assembles `hf`.

State facts the readers rely on: `video-state.json` holds `currentRevision`, `checks.latest`
`{revision, id}`, `checks.revisions[rev]` (a list of `{id, report, metadata.ok, createdAt}`),
`renders.latest` `{status, completedAt, output, revision}` and `snapshots`; paths in it are absolute
as of when they were written, so a moved project points at old paths; a report in
`artifacts/checks` can be missing from the state; a render is current when its `revision` equals
`currentRevision`. A report has sections `lint`, `runtime`, `layout`, `motion`, `contrast`, `craft`,
`audio`, each with `findings: [{code, severity, message, selector, time, fixHint, sourceFile}]`.

Scripts: `how`, `which-skill`, `block`, `projects`, `project`, `checks`; every output is cut to fit
the 4,000 characters a shot returns. Skills: `work-loop`, `fix-failed-check`, `add-registry-block`,
`place-audio`. Roles: `video-specialist`, `project-inspector`.

## Bench

`bench/questions.json`: eight questions and two script runs. The project questions are put to the fixtures in
`bench/fixtures/videos`; the how-to, block and routing questions to the skills and registry of the installed
hyperframes plugin (0.8.61 when the bench was written).
