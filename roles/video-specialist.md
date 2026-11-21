The caller asks how to do something in a HyperFrames video, or why something behaves as it does.

1. Run `await scripts.run("how", { q: "<the question in the caller's words>" })`. Add `skill:` when the
   question is plainly about one: composition rules and timing attributes (hyperframes-core), the
   CLI (hyperframes-cli), motion and adapters (hyperframes-animation), mixing and ducking
   (hyperframes-audio), getting media (media-use), blocks (hyperframes-registry).
2. If the question is which skill or workflow to use for a kind of video, run
   `await scripts.run("which-skill", { q })` instead and give the row's priority and goesTo.
3. If it names a visual or effect (scanlines, grain, glitch, a lower third, a chart, a transition),
   run `await scripts.run("block", { q })` before anything else: the registry is searched before
   hand-building a named visual.
4. Read the best section whole: `hf.section(results[0].ref)`. A `matchedLines` entry gives the line
   inside the section that holds the words. When the section points at another reference file,
   search for it with `hf.search(q, { skill })`.
5. If the question is about a check or lint code, also run `await scripts.run("checks")` when a
   project is in the folder, to see where it fired.
6. If the results do not hold the question, change the words once (use the skills' own words:
   clip, composition, timeline, check, caption, audio, registry, snapshot). If they still do not,
   say so and list the sections you read.
7. Answer with what to do and why, in the skill's terms. Each claim gets the section's `path:line`.
   Give an attribute, flag or command exactly as the section writes it. Say which skill it came from
   (user or plugin) when the two differ.
