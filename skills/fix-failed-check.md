Fix a failed or warned HyperFrames check: read the finding, find the element, apply the skill's fix, check again

This playbook condenses `hyperframes-cli/references/lint-validate-inspect.md` (check, escape
hatches) and the contract in `hyperframes-core/SKILL.md`. The request must have asked for a change.

## Steps

1. `await scripts.run("checks", { path })`. For each finding with severity `error`, then `warning`,
   note `code`, `element`, `times`, `file`, `fix` and `explainedAt`.
2. Read the skill line: `hf.section("<explainedAt path>:<line>")`. If `explainedAt` is empty, the
   skills do not name the rule; the finding's own `fix` and `ruleSource` are all there is. Say so.
3. Open the composition at the element: `repo.read` of the project folder (relative to the repository) plus `file`, and `repo.rg` for the `element`'s id.
4. Decide what the finding is:
   - A real defect (text outside its box, contrast, a missing id, a timeline that is not
     registered): fix the source the way the `fix` line or the skill says.
   - A deliberate layout (an entrance that travels in, a demo cursor over a heading): mark intent in
     the HTML and re-run. The attributes are `data-layout-allow-overflow`,
     `data-layout-allow-overlap`, `data-layout-allow-occlusion`, `data-layout-allow-caption-zone`,
     `data-layout-ignore`, and `data-hold` for stillness that `dead_stretch` should not count. Put
     the attribute on the specific element, never a scene or root wrapper.
   - A craft warning (`line_unread`, `dead_stretch`, `text_below_floor`, `first_frame_empty`,
     `film_silent`): these are warnings even under `--strict`. Change the film only when the
     request wants it; otherwise report them as measured.
   - A finding at a single sample (an entrance in flight) is info and does not gate.
5. Edit with `repo.edit`. Change one finding's cause at a time.
6. `await hf.cli(["check", "--json"], { dir })`, then `await scripts.run("checks", { path })`.
   Confirm the code is gone or has fewer rows, and that no new error appeared.
7. Answer: for each finding, what it was (code, element, time), what you changed (file and line),
   and the result of the new check. Leave what you did not fix, and say why.

## Fixes the skills name for common codes

- `gsap_css_transform_conflict`: set the initial state in the tween with `gsap.fromTo`, not in CSS.
- `gsap_animates_clip_element`: animate a child of the `.clip`, not the clip itself.
- `media_missing_id`: give the `<audio>` an `id`.
- `media_crossorigin_breaks_preview`: remove `crossorigin` from the media element.
- `video_nested_in_timed_element`: time the wrapper or the video, not both.
- `font_family_without_font_face`: an `@font-face` to a file in the project.
- `standalone_composition_wrapped_in_template`: the top-level `index.html` root is not in a `<template>`; a sub-composition is.

Confirm each with `hf.search("<code>")` before you apply it; the list is a reminder, not the source.
