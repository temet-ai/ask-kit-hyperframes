export const meta = {
  purpose:
    "Sections of the HyperFrames skills that answer a how-to or why question, ranked, each with path:line, the skill it comes from (the user's own skill ahead of the plugin's skill of the same name), the section's opening lines and the lines that hold the query's words. It indexes the heading structure of ~30 skills and their references, so a result is a section and never a whole skill. Words people use (subtitles, voiceover, scanlines, why does it fail) are mapped to the skills' words. A snake_case check code in the question ranks the sections that name it first. With read: true the best section's text comes back too.",
  params: {
    q: "the question in plain words, required",
    skill: "limit to one skill, for example hyperframes-core, hyperframes-cli, hyperframes-animation, hyperframes-audio, media-use, hyperframes-registry, embedded-captions",
    max: "sections to return, default 5",
    read: "true to include the first 25 lines of the best section, default false (read more with hf.section(ref))",
  },
  returns: "{query, searchedFor, sections, found, results:[{ref:'path:line', skill, source:'user'|'plugin', heading, lines, opening:[2 lines], matchedLines:['N: text'], score}], read?:{ref, heading, from, to, cut, text}}",
  example: 'await scripts.run("how", { q: "why must every audio element have an id", read: true })',
};

export default async function ({ hf }, { q, skill, max = 5, read = false } = {}) {
  if (!q) throw new Error("q is required: the question in plain words");
  const r = hf.search(q, { skill, max });
  if (read && r.results[0]) r.read = hf.section(r.results[0].ref, { max: 25 });
  hf.fit(r, ["results"], 3800);
  if (!r.results.length) r.note = "nothing matched: try the words the skills use (check, lint, clip, composition, timeline, caption, audio, registry, snapshot, render) or drop `skill`";
  return r;
}
