Make or change a HyperFrames video: brief, composition, check, look at frames, fix, render (the loop the hyperframes and hyperframes-cli skills describe)

This playbook condenses `hyperframes/SKILL.md` (Contract, Work loop) and
`hyperframes-cli/SKILL.md` (The loop). Read the sections it names with `hf.section` before you
change anything; the skills hold the exact rules.

## Before you start

1. `await scripts.run("projects")` and `await scripts.run("project", { path })` for an existing
   project: its length, clips, missing assets and last check.
2. Name the workflow that owns the kind of video: `await scripts.run("which-skill", { q })`. A
   specific edit to an existing project skips routing; build on what is there.
3. A named visual (scanlines, grain, a lower third, a chart): `await scripts.run("block", { q })`
   before writing it by hand. Read `skills.read("add-registry-block")` to add one.

## The contract to hold while editing

Read `hf.find("hyperframes", "contract")` for the twelve rules. The ones that break most often:

- Every timed element has `class="clip"`, `data-start` and `data-duration` in seconds.
- The video's length is the root's `data-duration`.
- Each composition builds one paused timeline and registers it after its tweens:
  `window.__timelines["<data-composition-id>"] = tl`.
- No `Date.now()`, unseeded `Math.random()`, network fetches, timers or `repeat: -1`.
- Never tween `display`, `visibility` or `autoAlpha` on a `.clip`; animate a child.
- Every `<audio>` has an `id`, or it is left out of the mix.

## Steps

1. Edit the composition with `repo.edit` (only when the request asked for a change). Keep ids,
   tracks, variables and media paths you were not asked to change.
2. `await hf.cli(["lint", "--json"], { dir })` after the first pass and after structural changes.
3. `await hf.cli(["check", "--json"], { dir })`. Fix every error; weigh every warning. While a lint
   error remains, the layout and contrast audits do not run: `0 samples` means nothing was
   checked. Read `skills.read("fix-failed-check")` for each finding.
4. `await hf.cli(["snapshot", "--at", "<seconds>"], { dir })`, with a midpoint of every scene, and
   report the image paths under `.hyperframes/artifacts/snapshots/`. You cannot look at the
   images; say that the caller should.
5. Do not run `preview`. Give the caller `npx hyperframes preview` and stop there unless they asked
   for the file.
6. Render only when asked: `await hf.cli(["render", "--quality", "draft", "-o", "renders/<name>.mp4"], { dir, timeoutMs: 900000 })`
   (`draft` while iterating, `looks` for review, `delivery` for the final; the CLI skill's
   "Render where" table has the rest). It runs in the foreground. Afterwards check that the output
   file exists and is not empty with `repo.run`, and report its path and size.

## The answer

State what you changed (file and line), the last check result, the snapshot paths if you took
any, and the render path and size if you rendered.
