// The modeling skills (MODELING-SKILLS.md) for the MCP servers (stdio server.js, HTTP http.js, the MCP App workshop-app.js).
// One source for everything an agent is told about them:
//   SKILL_WORKFLOW  the compact fallback workflow (the essentials of the skills in one sentence list)
//   SKILL_NOTE      the servers' instructions (the pointer to the skills + the workflow)
//   SKILL_HINT      the end of the main modeling tools' descriptions (build_model, open_workshop): hosts that drop the
//                   instructions, the resources and the prompts still show tool descriptions
//   SKILL_POINTER   the short form for a tool that continues such work (workshop_edit)
//   skillReminder() one line in the result of a large modeling call (a host may keep an old tool list: results are fresh)
// and three ways to the full text, always the same text: the modeling_skill tool (no argument: the list; name: one skill;
// names / task: several skills in ONE call, their shared part once), the resources skill://<name> and the prompts <name>
// (argument brief: what to model). The files: <name>/SKILL.md under the Claude plugin's skills (plugins/spi3der/skills/,
// plugins/spider-paint/skills/) or skills/, beside this server.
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

/** The skills that go together for a kind of task: modeling_skill { task } gives them in one call. */
export const SKILL_SETS = {
  vehicle: ['reference-modeling', 'hard-surface-modeling', 'scale-and-proportions', 'mesh-topology', 'geometry-validation'],
  machine: ['hard-surface-modeling', 'scale-and-proportions', 'mesh-topology', 'geometry-validation'],
  building: ['architectural-modeling', 'scale-and-proportions', 'procedural-modeling', 'geometry-validation'],
  character: ['character-modeling', 'mesh-topology', 'face-materials', 'geometry-validation'],
  prop: ['low-poly-modeling', 'face-materials', 'geometry-validation'],
  nature: ['organic-modeling', 'procedural-modeling', 'low-poly-modeling', 'geometry-validation'],
  scene: ['scene-composition', 'scale-and-proportions', 'procedural-modeling', 'geometry-validation'],
  science: ['scientific-modeling', 'scale-and-proportions', 'geometry-validation'],
  reference: ['reference-modeling', 'scale-and-proportions', 'mesh-topology', 'geometry-validation'],
};
const MAX_AT_ONCE = 6;

export const SKILL_WORKFLOW =
  'Modeling workflow: (1) choose the fitting modeling skills and (2) read them; (3) from the reference fix the real dimensions and proportions (overall length, width, height, the key ratios) before any geometry; (4) choose the construction of each part: add_extrusion profiles, add_mesh lofted sections, extrude_face / move_vertices shaping, boolean cuts, purposeful bevels and tapers (a box only for a part that really is a box); (5) set an object and face budget first (tens of objects, not hundreds); (6) build the primary masses at true size before any small detail, the whole object (back, sides, underside), coloured by face materials; (7) whatever repeats (wheels, bolts, windows, posts) is ONE prototype (grouped if it has pieces) placed with the instance step, also sized, turned or recoloured, never the same geometry twice; (8) look at the result from several views (front, side, top, back, underside); (9) correct what the views show; (10) run the geometry-validation checks before saying it is done. Send the steps in a few large batches and check at milestones, not after every single step.';

const names = () => skills().map((s) => s.name);
const sets = () => Object.entries(SKILL_SETS).map(([k, v]) => `${k} (${v.join(', ')})`).join('; ');

export const SKILL_NOTE = `Model well: before building anything more than a box, call modeling_skill with the fitting skill (${names().filter((n) => n !== 'geometry-validation').join(', ')}) and follow its workflow; finish with geometry-validation. Several skills come in one call: modeling_skill { task: "vehicle" } or { names: [...] }; the same texts are the resources skill://<name> and the prompts <name>. ${SKILL_WORKFLOW}`;

export const SKILL_HINT = ` MODELING SKILLS: a complex model (a vehicle, a machine, a building, a character, a scene: anything more than a few boxes) requires the modeling skills first: call modeling_skill { task } (${Object.keys(SKILL_SETS).join(', ')}) or { names: [...] } once, read the answer and follow it (without that tool in this host: the resources skill://<name> or the prompts <name> hold the same text). ${SKILL_WORKFLOW}`;

export const SKILL_POINTER =
  ' The modeling workflow of open_workshop holds here too: follow the modeling skills already read (modeling_skill), instance what repeats, send the steps in a few batches, and before saying it is done look from several views and run the geometry-validation checks.';

/** a line for the result of a modeling call with many steps, or undefined (a short call needs none) */
export const skillReminder = (stepCount) =>
  stepCount >= 12
    ? 'Complex model: if the modeling skills were not read yet, call modeling_skill { task } (or read skill://<name>) before the next steps. No modeling_skill among your tools: the host holds an old tool list of this server, ask the user to refresh / reconnect it. Then: instances for repeats, several views, geometry-validation before done.'
    : undefined;

const list = () =>
  `The modeling skills (modeling_skill { name } gives one, { names: [...] } several in one call):\n${skills()
    .map((s) => `- ${s.name}: ${s.description}`)
    .join('\n')}\nSets by task (modeling_skill { task } gives the whole set in one call): ${sets()}.`;

const textOf = (name) => {
  const s = skills().find((x) => x.name === name);
  return s ? `# skill: ${s.name}\n\n${s.text}` : null;
};

// Several skills in one answer: every skill ends with the same "Shared constraints" section, which is given once.
const SHARED = /\n## Shared constraints\n([\s\S]*)$/;
const severalOf = (wanted) => {
  const shared = new Set();
  const parts = wanted.map((n) => {
    const t = textOf(n);
    const m = SHARED.exec(t);
    if (!m) return t;
    shared.add(m[1].trim());
    return t.slice(0, m.index).trim();
  });
  return `${parts.join('\n\n')}\n\n# Shared constraints (of every skill above)\n\n${[...shared].join('\n\n')}`;
};

const unknown = (n) => Object.assign(new Error(`no skill "${n}". ${list()}`), { skill: true });

/** the tool: { name, description, inputSchema, annotations, run(args) -> { text } } */
export const modelingSkillTool = {
  name: 'modeling_skill',
  description: `How to model a kind of thing well in this engine: the workflow and checks of the modeling skills. Call it BEFORE modeling anything more than a few boxes. No argument: the list of skills. name: one skill. names: several skills in one call. task: the set of skills for a kind of task in one call (${Object.keys(SKILL_SETS).join(', ')}), e.g. { task: "vehicle" } for a car or truck from a reference. Read-only, nothing changes.`,
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'one skill (no argument at all: the list)', enum: names() },
      names: { type: 'array', description: `several skills in one answer (at most ${MAX_AT_ONCE}; their shared constraints are given once)`, items: { type: 'string', enum: names() }, maxItems: MAX_AT_ONCE },
      task: { type: 'string', description: 'the kind of task: its whole set of skills in one answer', enum: Object.keys(SKILL_SETS) },
    },
  },
  annotations: { title: 'Modeling skill', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  run: (args = {}) => {
    const wanted = [];
    if (args.task !== undefined) {
      const set = SKILL_SETS[String(args.task)];
      if (!set) throw Object.assign(new Error(`no task "${args.task}". Tasks: ${sets()}`), { skill: true });
      wanted.push(...set);
    }
    if (args.names !== undefined) {
      if (!Array.isArray(args.names)) throw Object.assign(new Error('names: a list of skill names'), { skill: true });
      wanted.push(...args.names.map(String));
    }
    if (args.name) wanted.push(String(args.name));
    const unique = [...new Set(wanted)];
    if (!unique.length) return { text: list() };
    for (const n of unique) if (!textOf(n)) throw unknown(n);
    if (unique.length > MAX_AT_ONCE) throw Object.assign(new Error(`at most ${MAX_AT_ONCE} skills in one call (asked: ${unique.length})`), { skill: true });
    return { text: unique.length === 1 ? textOf(unique[0]) : severalOf(unique) };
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
