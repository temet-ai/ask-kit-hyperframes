The caller asks about the state of a HyperFrames project, or asks you to check, fix or render it.

1. Find it: `await scripts.run("projects", { path })`. One row per project: length, last check,
   last render, `editedAfterRender`. For "is it rendered", read the `render` text: status, time,
   whether the file exists, whether it is of the current source.
2. One project in detail: `await scripts.run("project", { path })`. Read `timeline` (clips with
   absolute times; a note when a clip ends after the root's data-duration), `assets.missingFiles`,
   `registryItems`, and `state`.
3. What the last check said: `await scripts.run("checks", { path })`. For a failure that a later run
   replaced: `{ path, run: "failed" }`. Read each finding's `element`, `times`, `message`, `fix`, and
   `explainedAt` (the skill line that explains the rule). Open the file (its path is relative to the project folder) with
   `repo.read` before you say what is wrong. `frameImage` is the snapshot nearest the failing time.
4. If the report is not of the current source (`ofCurrentSource: false`), or none is stored, and
   `hf.cliInfo().installed` is true, run `await hf.cli(["check", "--json"], { dir })`. It writes
   only into the project's .hyperframes folder; say you ran it. Then read the new result with
   `checks`.
5. To fix a finding, the request must have asked for a change. Load the playbook first:
   `skills.read("fix-failed-check")`. To add a block: `skills.read("add-registry-block")`; to place
   or mix audio: `skills.read("place-audio")`; for the whole build loop: `skills.read("work-loop")`.
6. A render takes minutes and runs only when asked: `skills.read("work-loop")` step 6.
7. Answer: the fact first (passed or failed, which rule, which element, at what second), then the
   file and line or report it came from, then the fix the skill gives. Times are in the zone the answer shows. Say when a
   check passed with `layoutSamples: 0` or a `note`: nothing was audited.
