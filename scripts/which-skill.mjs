export const meta = {
  purpose:
    "Which HyperFrames skill owns a kind of video or a job, and why. Reads the entry skills' own routing tables (the plugin's 'Route fresh creation' priority table and 'Load domain skills on demand' table, the user skill's 'What to read' table) and the skills' descriptions, and returns the matching table rows with path:line, the skill each row names, and the entry skill's notes on ambiguous cases. The first matching row of the priority table wins; priority is the row's number. Read `notes` before choosing between rows: they are the entry skill's rules for ambiguous cases (a short logo sting is motion-graphics, not music-to-video, even when a track is mentioned).",
  params: { q: "the kind of video or job in plain words, required (a launch video from a website, captions on a talking head, a 6 second logo sting, a beat-synced music video)", max: "rows to return, default 4" },
  returns: "{query, routing:[{priority, ref:'path:line', source, under, request, goesTo}], skillsByDescription:[{skill, source, ref, description, score}], notes:[{ref, text}]}",
  example: 'await scripts.run("which-skill", { q: "explain a pull request" })',
};

export default async function ({ hf }, { q, max = 4 } = {}) {
  if (!q) throw new Error("q is required: the kind of video or job in plain words");
  const r = hf.route(q, { max });
  if (!r.routing.length && !r.skillsByDescription.length) r.note = "no routing row matched; the catch-all is general-video (priority 10) for a custom video, hyperframes for anything else";
  return r;
}
