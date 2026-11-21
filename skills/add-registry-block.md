Find and add a registry block or component to a HyperFrames project and wire it into the composition

This playbook condenses `hyperframes-registry/SKILL.md` and its `references/wiring-blocks.md` and
`wiring-components.md`. Adding needs the network and writes into the project, so the request must
have asked for it.

## Steps

1. Search: `await scripts.run("block", { q: "<what the beat should do, in English>" })`. The catalog
   is English; another language finds nothing. Read `kind`: a block is a scene, a component is a
   snippet, an example is a whole project.
2. Take the largest unit that fits. Read its `does`, `size` and `seconds` against the composition.
3. If nothing fits, say so. The registry skill says to report the gap before hand-building the
   move: `npx hyperframes feedback --search-miss "<query>" --wanted "<the move>"`. That command
   sends a report, so give it to the caller; do not run it.
4. Add it: `await hf.cli(["add", "<name>", "--json"], { dir })` (the project folder). It prints the
   files written and a snippet. A tag name installs every block with that tag, so use an exact name.
   Where files go comes from `hyperframes.json` (`paths.blocks`, `paths.components`).
5. Wire it. For a block, mount it in the host `index.html` or scene:
   `<div data-composition-id="<the block's own id>" data-composition-src="compositions/<name>.html" data-start="<s>" data-duration="<s, at most the block's>" data-track-index="<n>" data-width="<w>" data-height="<h>"></div>`.
   Open the installed file and copy its `data-composition-id` exactly. Position it with a `style`
   on the host div. For a component, copy its markup, `<style>` and script into the scene, and follow
   the comment block in the file if it hooks into your timeline.
6. Keep the item's ids prefixed as installed. Set its variables for this mount with
   `data-variable-values='{"title":"..."}'` on the host, and point its colours and fonts at the
   project's.
7. `await hf.cli(["check", "--json"], { dir })`, then `await scripts.run("project", { path })` to see
   the block in `registryItems` with `mounted: true`.
8. Answer: the item name and kind, the files written, the host line you added (file and line), and
   the result of the check.
