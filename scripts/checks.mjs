export const meta = {
  purpose:
    "What the last check of a HyperFrames project reported, from the report the CLI saved (.hyperframes/artifacts/checks/<id>.json). Findings are grouped by rule: code, severity, section (lint, runtime, layout, motion, contrast, craft, audio), count, the times they were seen, the first element (selector), the message and the CLI's own fix line, the composition file, the snapshot image nearest the first time when one exists, the skill line that explains the rule (path:line) and where the rule is defined in the plugin's source. Also says whether the report is of the current source and lists earlier runs with ok or failed. A folder holding several projects gives each one's top findings. run: 'failed' shows the newest stored run that failed, which is how a failure that was fixed later is read. '0 samples' or browserSkipped means the layout and contrast audits did not run, so the report is not a pass.",
  params: { path: "a project folder, or a folder holding several (default the working folder)", run: "latest (default), failed, or the first characters of a stored run's id", limit: "rule groups per project, default 12 for one project and 5 for several" },
  returns: "{name, report, at, ofCurrentSource, ok, errors, warnings, info, sections:'lint 1 warning; craft 1 warning', layoutSamples, contrast, note?, findings:[{code, severity, section, count, times, element, message, fix, file, frameImage?, explainedAt?:'path:line (heading)', ruleSource?:'path:line'}], runs:['id passed|FAILED time (source rev)'], cut?}  (a folder of several projects: {found, failing, projects:[{name, ok, errors, warnings, at, ofCurrentSource, findings:['code severity xN at T s element']}]})",
  example: 'await scripts.run("checks", { path: "videos/lantern-title", run: "failed" })',
};

export default async function ({ hf }, { path, run, limit } = {}) {
  const here = hf.findProjects(path, { depth: 4, max: 40 });
  if (!here.length) throw new Error(`no HyperFrames project under ${path ?? hf.root}; name a folder with path`);
  if (here.length === 1) return hf.checks(here[0], { run, limit: limit ?? 12 });
  const projects = here.map((d) => {
    const c = hf.checks(d, { run, limit: limit ?? 4 });
    return {
      name: c.name, ok: c.ok, errors: c.errors, warnings: c.warnings, at: c.at, ofCurrentSource: c.ofCurrentSource,
      findings: (c.findings ?? []).map((f) => `${f.code} ${f.severity} x${f.count}${f.times ? " at " + f.times.slice(0, 3).join(",") + " s" : ""}${f.element ? " " + f.element.slice(0, 40) : ""}`),
      ...(c.note ? { note: c.note } : {}),
    };
  });
  return hf.fit({ found: projects.length, failing: projects.filter((p) => p.ok === false).map((p) => p.name), projects }, ["projects"], 3800);
}
