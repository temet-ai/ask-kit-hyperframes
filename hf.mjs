// The `hf` global: the HyperFrames skill family as an index, the registry catalog, HyperFrames projects
// read from their files, and the hyperframes CLI when it is installed. A question never changes
// anything: the CLI calls that change a project or render are held unless the caller asked for a change.
import path from "node:path";
import { expand, fit, setTimeZone, tilde } from "./lib.mjs";
import { createCli } from "./cli.mjs";
import { createProjects } from "./project.mjs";
import { createRegistry } from "./registry.mjs";
import { createSkills, findPlugin } from "./skills.mjs";

export function make({ settings, push, cwd, act }) {
  setTimeZone(settings?.HF_TIMEZONE);
  const userSkillsDir = process.env.SKILLS_DIR || settings?.SKILLS_DIR || "~/.claude/skills";
  const plugin = findPlugin(settings?.PLUGIN_DIR);
  const skills = createSkills({ userSkillsDir, plugin });
  const registry = createRegistry({ plugin });
  const projects = createProjects({ skills, registry });
  const cli = createCli({ binSetting: settings?.HF_BIN, act: !!act });
  const root = path.resolve(expand(settings?.HF_REPO || cwd || process.cwd()));

  return {
    root,
    where() {
      const n = registry.load().items;
      return {
        userSkillsDir: tilde(path.resolve(expand(userSkillsDir))), plugin: plugin ? { version: plugin.version, root: tilde(plugin.root), found: plugin.from } : null,
        registry: { blocks: n.filter((i) => i.kind === "block").length, components: n.filter((i) => i.kind === "component").length, examples: n.filter((i) => i.kind === "example").length },
        cli: cli.info(root), skills: skills.list(),
      };
    },
    skills: () => skills.list(),
    fit,
    search: (q, o) => skills.search(q, o),
    section: (ref, o) => skills.section(ref, o),
    find: (skill, ...words) => skills.find(skill, ...words),
    route: (q, o) => skills.route(q, o),
    blocks: (q, o) => registry.search(q, o),
    block: (name) => registry.byName(name),
    findProjects: (dir, o) => projects.find(dir ?? root, o).map((p) => p.dir),
    projects(dir, o) {
      const base = path.resolve(expand(dir || root));
      const found = projects.find(base, o);
      return fit({ searched: base, found: found.length, projects: found.map((f) => projects.summary(f.dir, base)) }, ["projects"], 3800);
    },
    project: (p, o) => projects.detail(projects.resolveDir(expand(p || ""), root), o),
    checks(p, o) {
      const dir = projects.resolveDir(expand(p || ""), root);
      return projects.checks(dir, { ...o, pluginRoot: plugin?.root });
    },
    cli: (args, o) => cli.run(args, { ...o, dir: o?.dir ? path.resolve(expand(o.dir)) : root }),
    cliInfo: (dir) => cli.info(dir ? path.resolve(expand(dir)) : root),
  };
}
