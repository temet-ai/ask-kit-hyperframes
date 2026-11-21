export const meta = {
  purpose:
    "Every HyperFrames project under a folder, one row each: name, whether its files are still there, the root composition's length and size, the CLI release it pins, the last check (passed or failed, errors, warnings, when, and whether it checked the current source), the last render (status, when, whether the output file exists, whether it is of the current source) and whether the source files changed after the last render file was written. Read from the project's files and its .hyperframes state; nothing is run. A state folder whose project files are gone is listed with a note.",
  params: { path: "folder to search (default the working folder; a project folder itself works)", depth: "how deep to look, default 4", max: "projects to list, default 40" },
  returns: "{searched, found, projects:[{name, dir, files, length:'22 s, 1920x1080', cli, check:'passed, 0 errors, 3 warnings, <local time>, of an earlier source', render:'completed <time>, file exists, of an earlier source', editedAfterRender?, pendingChanges?, note?}], cut?}",
  example: 'await scripts.run("projects", { path: "videos" })',
};

export default async function ({ hf }, { path, depth = 4, max = 40 } = {}) {
  const r = hf.projects(path, { depth, max });
  if (!r.found) r.note = "no HyperFrames project here (looked for hyperframes.json, .hyperframes/video-state.json, or an index.html with data-composition-id); name a folder with path";
  return r;
}
