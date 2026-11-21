# ask-kit-hyperframes

An [ask-kit](https://github.com/temet-ai/ask-kit) kit that lets your coding agent's `ask` tool answer
questions about making videos with HyperFrames (HTML compositions rendered to video), and about a
HyperFrames project on disk. A cheap model searches the HyperFrames skills (your own and the installed
hyperframes plugin's) outside your agent's context and answers with the section's `path:line`.
It also reads a project's files and its `.hyperframes` state, so it can say what the last check
reported, which rule failed on which element and at what second, and whether the video was rendered.

Questions from its bench:

- In a HyperFrames composition, why does every audio element need an id? Which skill line says so?
- Did the last stored check of `how-an-ask-works` pass, when was it run, and was it run on the current source?
- Which registry block or component gives me film grain, and what command adds it?

## Install

You need [ask-kit](https://github.com/temet-ai/ask-kit#set-it-up). The kit reads
`~/.claude/skills` (your own `hyperframes`, `hyperframes-cli`, `hyperframes-registry`,
`media-use`, `reverse-any-video`, `style-sampling`) and the hyperframes plugin that
`~/.claude/plugins/installed_plugins.json` names; a part that is missing is left out. The
`hyperframes` command is optional: the kit looks in the project's `node_modules`, on PATH and in npm's
npx cache, and installs nothing. Without it, everything that reads files still works.

Paste this into your agent:

```
Read ~/.config/ask-kit/AGENTS.md, then add this kit: github.com/temet-ai/ask-kit-hyperframes
```

Or run it yourself:

```sh
ask-kit kit install temet-ai/ask-kit-hyperframes        # shows what it reads, changes and runs
ask-kit kit install temet-ai/ask-kit-hyperframes --yes  # installs and enables it
```

Restart your agents so `ask` lists `hyperframes`. The kit looks for projects under the git root of
the folder your agent works in (`HF_REPO`); a question that names a project path is answered there.

## What it carries

| | |
|---|---|
| Scripts | `how` (skill sections that answer a how-to, with path:line), `which-skill` (which skill owns a kind of video, from the entry skills' routing tables), `block` (registry blocks and components for a named visual, with the add command), `projects` (every project under a folder: length, last check, last render), `project` (one project: clips and their times, assets and missing files, blocks installed, state), `checks` (the last check grouped by rule, with the skill line that explains each) |
| Skills | `work-loop`, `fix-failed-check`, `add-registry-block`, `place-audio`: playbooks the investigator loads when the job calls for one |
| Roles | `video-specialist` for how-to and why questions; `project-inspector` for a project's state and failures |

Each script also runs with no model: `ask-kit run hyperframes projects path=...`, or
`ask(do: "hyperframes.checks", params: { path })` from an agent. A script's output stays under the
4,000 characters a shot returns, and says how many rows it cut.

The skill index covers up to six user skills and the plugin's 21 (about 420 Markdown files). Where a
user skill and a plugin skill share a name, the user's file is the one indexed and a result says
`source: "user"`; files only the plugin has stay searchable. The registry catalog is read from the
plugin's own copy (`registry/`), with no network, so it is the plugin's release, which can be older
than the CLI's.

## What it can change

A question changes nothing. `hf.cli` sorts every `hyperframes` command into reading, validating or
changing:

- Reading: `info`, `compositions`, `timeline` without an edit verb, `docs`, `lint`, `catalog`,
  `doctor`, `history` without `begin`, `end` or `undo`.
- Validating: `check` and `snapshot` run in a question. They write reports and images only into the
  project's own `.hyperframes` folder and the CLI's history store under `~/.cache/hyperframes`. `check` opens Chrome and takes about ten seconds for a 14 second film.
- Changing, only when the caller asked for a change (`act`): `render`, `init`, `add`, `capture`, the
  `timeline` edit verbs, `history begin|end|undo`, `media-treatment`, `tts`, `transcribe`, `beats`,
  `normalize-audio`, `remove-background`, `compare`, `clean`; and edits to composition files through
  the `repo` source. A render runs in the foreground with a 15 minute limit.
- Never: `preview` and `present` (servers that never end), `share`, `publish`, `cloud`, `lambda`,
  `cloudrun`, `auth`, `feedback`, `events`, `telemetry`, `upgrade`, `skills`, `open`, `usage`.

The CLI runs with telemetry and the update check turned off and without environment variables whose
names suggest a credential. The `repo` source excludes `.env` files, keys, tokens, `node_modules`,
media, fonts and the snapshot images, because what the investigator reads goes to a model.

## How well it works

`bench/questions.json` holds eight questions and two script runs, each with patterns its answer must
hold. The project questions are put to two small projects in `bench/fixtures/videos`; run the bench from
the kit's folder. The scripts were run on those fixtures and on real projects, and their output was read
against the check reports and state files it came from. The questions have not been run on a model yet;
`ask-kit kit test hyperframes` runs them.
