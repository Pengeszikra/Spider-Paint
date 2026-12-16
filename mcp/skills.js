// The modeling skills (MODELING-SKILLS.md) for the MCP servers (stdio server.js, HTTP http.js, the MCP App workshop-app.js):
// a sentence for their instructions, the modeling_skill tool (no name: the list; a name: the skill's text), the resources
// skill://<name> and the prompts <name> (argument brief: what to model). The files: <name>/SKILL.md under the Claude plugin's
// skills (plugins/spi3der/skills/, plugins/spider-paint/skills/) or skills/, beside this server. Nothing has to be called: the tool is
// there for hosts that read neither resources nor prompts (Copilot reads tools best).
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const DIRS = ['../skills/', '../plugins/spi3der/skills/', '../plugins/spider-paint/skills/'].map((d) => new URL(d, import.meta.url));
const OWN = new Set(['spi3der', 'spider-paint']); // (the plugins' own skills: how to use the tools, not modeling skills)

let cache = null;
/** [{ name, description, text }] in name order (read once) */
export const skills = () => {
  if (cache) return cache;
  const out = new Map();
  for (const dir of DIRS) {
    let names = [];
    try {
      names = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    } catch {
      continue;
    }
    for (const name of names) {
      if (OWN.has(name) || out.has(name)) continue;
      const file = new URL(`${name}/SKILL.md`, dir);
      if (!existsSync(file)) continue;
      const text = readFileSync(file, 'utf8');
      const description = text.match(/^description:\s*(.+)$/m)?.[1]?.trim() ?? '';
      out.set(name, { name, description, text: text.replace(/^---[\s\S]*?\n---\n/, '').trim() });
    }
  }
  cache = [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
  return cache;
};

export const SKILL_NOTE =
  'Model well: before building anything more than a box, call modeling_skill with the fitting skill (low-poly-modeling, hard-surface-modeling, architectural-modeling, organic-modeling, character-modeling, reference-modeling, scene-composition, scientific-modeling, procedural-modeling, face-materials, mesh-topology, scale-and-proportions) and follow its workflow; finish with geometry-validation. In short: decide the real size and a face budget first, block the main masses at true dimensions, shape them (tapered profiles, extrusions, purposeful bevels, not stacked spheres and boxes), build the whole object (back, sides, underside), colour by face materials, use instances wherever a thing repeats (model ONE prototype, group it if it has pieces, place every further one with the instance step, also sized, turned or recoloured; never build the same geometry twice), and look from several views before saying it is done.';

const list = () =>
  `The modeling skills (modeling_skill { name } gives one):\n${skills()
    .map((s) => `- ${s.name}: ${s.description}`)
    .join('\n')}`;

const textOf = (name) => {
  const s = skills().find((x) => x.name === name);
  return s ? `# skill: ${s.name}\n\n${s.text}` : null;
};

/** the tool: { name, description, inputSchema, annotations, run(args) -> { text } } */
export const modelingSkillTool = {
  name: 'modeling_skill',
  description:
    'How to model a kind of thing well in this engine: the workflow and checks of a modeling skill. Call it before modeling (no name: the list of skills; name: one skill), e.g. low-poly-modeling for a stylized prop, hard-surface-modeling for a machine or furniture, architectural-modeling for a building, character-modeling for a figure, and geometry-validation at the end. Read-only, nothing changes.',
  inputSchema: {
    type: 'object',
    properties: { name: { type: 'string', description: 'the skill (no name: the list)', enum: skills().map((s) => s.name) } },
  },
  annotations: { title: 'Modeling skill', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  run: (args = {}) => {
    if (!args.name) return { text: list() };
    const t = textOf(String(args.name));
    if (!t) throw Object.assign(new Error(`no skill "${args.name}". ${list()}`), { skill: true });
    return { text: t };
  },
};

/** resources/list entries */
export const skillResources = () =>
  skills().map((s) => ({ uri: `skill://${s.name}`, name: `Modeling skill: ${s.name}`, description: s.description, mimeType: 'text/markdown' }));

/** resources/read result for a skill:// uri, or null */
export const readSkill = (uri) => {
  const name = String(uri ?? '').match(/^skill:\/\/([a-z0-9-]+)$/)?.[1];
  const t = name && textOf(name);
  return t ? { contents: [{ uri, mimeType: 'text/markdown', text: t }] } : null;
};

/** prompts/list entries */
export const skillPrompts = () =>
  skills().map((s) => ({ name: s.name, title: s.name.replace(/-/g, ' '), description: s.description, arguments: [{ name: 'brief', description: 'what to model (optional)', required: false }] }));

/** prompts/get result, or null */
export const getSkillPrompt = (name, args = {}) => {
  const t = textOf(String(name ?? ''));
  if (!t) return null;
  const brief = String(args?.brief ?? '').trim();
  return {
    description: skills().find((s) => s.name === name).description,
    messages: [{ role: 'user', content: { type: 'text', text: `${t}\n\nFollow this skill${brief ? ` to model: ${brief}` : ' for the next model'}. Use the 3D tools of this server.` } }],
  };
};
