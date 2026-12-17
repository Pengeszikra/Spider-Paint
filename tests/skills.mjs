// The modeling skills reach an agent: discovery and retrieval over the real MCP handlers (stateless HTTP, the MCP App
// workshop, the Vercel / Cloud Run function, a real HTTP exchange with the Cloud Run server started from a copy of the
// Docker image's files), the fallback workflow in the main tools' descriptions, and the skill files in every package.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { handleMcp } from '../mcp/http.js';
import { handleWorkshopMcp, RESOURCE_URI } from '../mcp/workshop-app.js';
import { SKILL_SETS, SKILL_WORKFLOW, skills } from '../mcp/skills.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const NAME = pkg.name;
const NAMES = ['architectural-modeling', 'character-modeling', 'face-materials', 'geometry-validation', 'hard-surface-modeling', 'low-poly-modeling', 'mesh-topology', 'organic-modeling', 'procedural-modeling', 'reference-modeling', 'scale-and-proportions', 'scene-composition', 'scientific-modeling'];
assert.deepEqual(skills().map((s) => s.name), NAMES, 'the 13 modeling skills (the plugin\'s own skill is not one)');
for (const set of Object.values(SKILL_SETS)) for (const n of set) assert.ok(NAMES.includes(n), `set names a skill: ${n}`);

/** the whole contract, through any function (method, params) -> JSON-RPC result */
const contract = async (label, call, { workshop }) => {
  const init = await call('initialize', { protocolVersion: '2025-06-18' });
  assert.ok(init.capabilities.tools && init.capabilities.resources && init.capabilities.prompts, `${label}: capabilities`);
  assert.match(init.instructions, /modeling_skill/, `${label}: the instructions name the tool`);
  assert.ok(init.instructions.includes(SKILL_WORKFLOW), `${label}: the instructions hold the workflow`);
  assert.equal(init.instructions.split(SKILL_WORKFLOW).length, 2, `${label}: the workflow is there once`);

  // discovery: the tool list
  const tools = (await call('tools/list')).tools;
  const tool = (n) => tools.find((t) => t.name === n);
  const ms = tool('modeling_skill');
  assert.ok(ms, `${label}: modeling_skill is in tools/list`);
  assert.deepEqual(ms.inputSchema.properties.name.enum, NAMES, `${label}: name enum`);
  assert.deepEqual(ms.inputSchema.properties.names.items.enum, NAMES, `${label}: names enum`);
  assert.deepEqual(ms.inputSchema.properties.task.enum, Object.keys(SKILL_SETS), `${label}: task enum`);
  assert.equal(ms.inputSchema.required, undefined, `${label}: every argument is optional (old clients call it with none or name)`);
  for (const t of tools) {
    assert.equal(t.inputSchema.type, 'object', `${label}: ${t.name} schema`);
    JSON.stringify(t.inputSchema, (k, v) => (k === 'enum' ? assert.ok(Array.isArray(v) && v.length, `${label}: ${t.name} has no empty enum`) : 0, v));
  }
  // the main modeling tools carry the pointer to the skills and the fallback workflow
  for (const n of workshop ? ['build_model', 'open_workshop'] : ['build_model']) {
    const d = tool(n).description;
    assert.match(d, /requires the modeling skills first/, `${label}: ${n} says complex models need the skills`);
    assert.match(d, /modeling_skill \{ task \}/, `${label}: ${n} names the call`);
    assert.match(d, /skill:\/\/<name>/, `${label}: ${n} names the resources`);
    assert.ok(d.includes(SKILL_WORKFLOW), `${label}: ${n} holds the fallback workflow`);
    for (const word of ['dimensions and proportions', 'budget', 'primary masses', 'instance', 'several views', 'geometry-validation', 'batches'])
      assert.ok(d.includes(word), `${label}: ${n} workflow: ${word}`);
  }
  if (workshop) {
    assert.match(tool('workshop_edit').description, /modeling skills/, `${label}: workshop_edit points to the skills`);
    assert.match(tool('workshop_edit').description, /geometry-validation/, `${label}: workshop_edit ends with validation`);
    // MCP Apps stay as they were
    assert.equal(tool('open_workshop')._meta?.ui?.resourceUri, RESOURCE_URI, `${label}: the widget resource`);
    assert.equal(tool('open_workshop')._meta?.['openai/outputTemplate'], RESOURCE_URI, `${label}: the ChatGPT template`);
    for (const n of ['workshop_state', 'workshop_edit', 'workshop_poll', 'workshop_publish', 'workshop_reject', 'build_story', 'export_svg', 'debug_trace', 'report_widget_event']) assert.ok(tool(n), `${label}: ${n} stays`);
    const ui = (await call('resources/list')).resources.find((r) => r.uri === RESOURCE_URI);
    assert.equal(ui?.mimeType, 'text/html;profile=mcp-app', `${label}: the widget is a resource`);
  }

  // retrieval: every skill, the same text as a tool answer, a resource and a prompt
  const text = async (args) => (await call('tools/call', { name: 'modeling_skill', arguments: args })).content[0].text;
  const list = await text({});
  for (const n of NAMES) assert.ok(list.includes(`- ${n}: `), `${label}: the list has ${n}`);
  assert.ok(!list.includes(`- ${NAME}:`), `${label}: the plugin skill is not a modeling skill`);
  assert.match(list, /vehicle \(reference-modeling, hard-surface-modeling, scale-and-proportions, mesh-topology, geometry-validation\)/, `${label}: the list shows the sets`);
  const resources = (await call('resources/list')).resources.filter((r) => r.uri.startsWith('skill://'));
  const prompts = (await call('prompts/list')).prompts;
  assert.deepEqual(resources.map((r) => r.uri), NAMES.map((n) => `skill://${n}`), `${label}: 13 resources`);
  assert.deepEqual(prompts.map((p) => p.name), NAMES, `${label}: 13 prompts`);
  for (const n of NAMES) {
    const one = await text({ name: n });
    assert.ok(one.startsWith(`# skill: ${n}\n`) && /## Workflow/.test(one) && /## Shared constraints/.test(one) && one.length > 1500, `${label}: ${n} whole`);
    assert.equal((await call('resources/read', { uri: `skill://${n}` })).contents[0].text, one, `${label}: resource = tool (${n})`);
    const p = await call('prompts/get', { name: n, arguments: { brief: 'a chair' } });
    assert.ok(p.messages[0].content.text.startsWith(one) && /a chair/.test(p.messages[0].content.text), `${label}: prompt = tool + brief (${n})`);
    assert.equal(resources.find((r) => r.uri === `skill://${n}`).description, prompts.find((x) => x.name === n).description, `${label}: one description (${n})`);
    assert.ok(list.includes(`- ${n}: ${p.description}`), `${label}: the list has the same description (${n})`);
  }
  // several skills in one call: every workflow, the shared part once, much less than the five answers together
  const vehicle = await text({ task: 'vehicle' });
  for (const n of SKILL_SETS.vehicle) assert.ok(vehicle.includes(`# skill: ${n}\n`), `${label}: vehicle has ${n}`);
  assert.equal(vehicle.match(/^# skill: /gm).length, 5);
  assert.equal(vehicle.match(/Shared constraints/g).length, 1, `${label}: shared constraints once`);
  assert.match(vehicle, /Instances first/);
  let apart = 0;
  for (const n of SKILL_SETS.vehicle) apart += (await text({ name: n })).length;
  assert.ok(vehicle.length < apart * 0.6 && vehicle.length < 9000, `${label}: one call is small (${vehicle.length} of ${apart})`);
  assert.equal(await text({ names: SKILL_SETS.vehicle }), vehicle, `${label}: names = task`);
  assert.equal(await text({ names: ['mesh-topology'] }), await text({ name: 'mesh-topology' }));
  for (const args of [{ name: 'nope' }, { names: ['nope'] }, { task: 'nope' }, { names: NAMES }]) {
    const bad = await call('tools/call', { name: 'modeling_skill', arguments: args });
    assert.equal(bad.isError, true, `${label}: ${JSON.stringify(args).slice(0, 40)} is refused`);
  }
  assert.ok((await call('resources/read', { uri: 'skill://nope' }, true)).error, `${label}: unknown resource`);

  // a large modeling call is reminded of the skills (a host may hold an old tool list); a small one is not
  const box = (i) => ({ tool: 'add_box', args: { name: `b${i}`, size: [1, 1, 1], at: [i * 2, 0.5, 0] } });
  const many = Array.from({ length: 12 }, (_, i) => box(i));
  const outOf = (r) => JSON.parse(r.content[0].text);
  const big = outOf(await call('tools/call', { name: 'build_model', arguments: { steps: many, render: 'none' } }));
  assert.match(big.modeling, /modeling_skill/, `${label}: build_model reminder`);
  assert.equal(outOf(await call('tools/call', { name: 'build_model', arguments: { steps: [box(0)], render: 'none' } })).modeling, undefined);
  if (workshop) {
    assert.match(outOf(await call('tools/call', { name: 'open_workshop', arguments: { steps: many } })).modeling, /old tool list/, `${label}: open_workshop reminder`);
    assert.equal(outOf(await call('tools/call', { name: 'open_workshop', arguments: { steps: [box(0)] } })).modeling, undefined);
  }
};

const ctx = { origin: 'https://x.example', fetchText: async () => '' };
const direct = (handle) => async (method, params, raw) => {
  const r = await handle({ jsonrpc: '2.0', id: 1, method, params }, ctx);
  return raw ? r : (assert.ok(r.result, `${method}: ${JSON.stringify(r.error)}`), r.result);
};
await contract('http', direct(handleMcp), { workshop: false });
// the MCP App answers what it owns and hands the rest to the stateless server, as api/mcp.mjs does
await contract('workshop', direct(async (m, c) => (await handleWorkshopMcp(m, c)) ?? handleMcp(m, c)), { workshop: true });

// --- packages -------------------------------------------------------------------------------------------------------
// a real HTTP exchange with the function's handler, run in a folder that holds only what a package holds
const PROBE = `
import { createServer } from 'node:http';
const handler = (await import(process.argv.at(-1))).default;
const s = createServer((req, res) => handler(req, res)).listen(0, '127.0.0.1', () => console.log('PORT ' + s.address().port));
`;
const overHttp = async (label, dir, entry = 'api/mcp.mjs') => {
  const child = spawn(process.execPath, ['--input-type=module', '-e', PROBE, new URL(entry, `file://${dir}/`).href], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', (c) => { out += c; });
  child.stderr.on('data', (c) => { err += c; });
  try {
    for (let i = 0; i < 100 && !/PORT \d+/.test(out); i++) {
      assert.equal(child.exitCode, null, `${label}: the function does not load in its package: ${err.slice(-600)}`);
      await delay(100);
    }
    const url = `http://127.0.0.1:${/PORT (\d+)/.exec(out)[1]}/mcp`;
    await contract(label, async (method, params, raw) => {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 7, method, params }) });
      assert.equal(res.status, 200, `${label}: ${method} HTTP ${res.status}`);
      const r = await res.json();
      return raw ? r : (assert.ok(r.result, `${method}: ${JSON.stringify(r.error)}`), r.result);
    }, { workshop: true });
  } finally {
    child.kill();
  }
};
const copyTo = (dir, files) => {
  for (const f of files) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    cpSync(join(ROOT, f), join(dir, f));
  }
};
let tracked = null;
try {
  tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter((f) => f && existsSync(join(ROOT, f)));
} catch { /* an installed package has no git: the package tests need the checkout */ }

// the ignore files: a path cannot be let back in under an excluded parent folder, so a bare `plugins` line (with
// `!plugins/<name>/skills` after it) leaves the server without a single skill
const ignoreRules = (file) => readFileSync(join(ROOT, file), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
for (const f of ['.dockerignore', '.gcloudignore']) {
  const lines = ignoreRules(f);
  assert.ok(!lines.includes('plugins') && !lines.includes('plugins/'), `${f}: a bare plugins line shuts the skills out of the image`);
  assert.ok(lines.includes(`!plugins/${NAME}`) && lines.includes(`!plugins/${NAME}/skills`), `${f}: the skills folder is let back in, parent first`);
}
// the plugin's MCP endpoint is the project's
const endpoint = JSON.parse(readFileSync(join(ROOT, `plugins/${NAME}/.mcp.json`), 'utf8')).mcpServers[NAME].url;
assert.equal(endpoint, pkg.brand.mcp, 'the Claude plugin uses the project\'s MCP endpoint');
assert.equal(JSON.parse(readFileSync(join(ROOT, 'mcp.json'), 'utf8')).mcpServers[NAME].url, pkg.brand.mcp, 'the ChatGPT plugin uses the project\'s MCP endpoint');

if (tracked) {
  const tmp = mkdtempSync(join(tmpdir(), 'skills-pkg-'));
  try {
    // the Docker image (Cloud Run): the tracked files the .dockerignore lets through (the last matching rule decides)
    const rules = ignoreRules('.dockerignore').map((l) => {
      const not = l.startsWith('!');
      const re = new RegExp(`^${(not ? l.slice(1) : l).replace(/\/$/, '').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*')}(/.*)?$`);
      return { not, re };
    });
    const inImage = tracked.filter((f) => rules.reduce((keep, r) => (r.re.test(f) ? r.not : keep), true));
    const image = join(tmp, 'image');
    copyTo(image, inImage);
    assert.equal(inImage.filter((f) => /^plugins\/[^/]+\/skills\/[^/]+\/SKILL\.md$/.test(f)).length, 14, 'the image holds the 13 skills (and the plugin\'s own)');
    assert.ok(!existsSync(join(image, 'tests')) && !existsSync(join(image, '.github')), 'the image is not the checkout');
    await overHttp('docker image over HTTP', image);

    // the npm package
    const packed = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].files.map((f) => f.path);
    for (const n of NAMES) assert.ok(packed.includes(`plugins/${NAME}/skills/${n}/SKILL.md`), `npm package: ${n}`);
    for (const f of ['mcp/skills.js', 'mcp/http.js', 'mcp/workshop-app.js', 'mcp/workshop-client.js', 'api/mcp.mjs']) assert.ok(packed.includes(f), `npm package: ${f}`);

    // the Vercel function (where there is one): what its imports reach, plus vercel.json's includeFiles. A file the code
    // reads at run time (readFileSync) and neither names is not deployed, and the function then fails on every request.
    if (existsSync(join(ROOT, 'vercel.json'))) {
      const inc = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8')).functions['api/mcp.mjs'].includeFiles;
      const globs = inc.replace(/^\{|\}$/g, '').split(',');
      const traced = new Set();
      const trace = (f) => {
        if (traced.has(f) || !existsSync(join(ROOT, f))) return;
        traced.add(f);
        for (const m of readFileSync(join(ROOT, f), 'utf8').matchAll(/(?:from\s*|import\s*\(\s*|^\s*import\s+)['"](\.{1,2}\/[^'"]+)['"]/gm)) trace(posix.normalize(posix.join(posix.dirname(f), m[1])));
      };
      trace('api/mcp.mjs');
      const included = tracked.filter((f) => traced.has(f) || globs.some((g) => (g.endsWith('/**') ? f.startsWith(g.slice(0, -2)) : f === g)));
      const fn = join(tmp, 'vercel');
      copyTo(fn, included);
      assert.ok(!existsSync(join(fn, 'tests')), 'the function is not the checkout');
      await overHttp('vercel function over HTTP', fn);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
console.log(`skills ok: 13 skills as a tool, resources and prompts over http, the workshop app${tracked ? ', the Docker image and the npm package' : ''}; the workflow in the modeling tools`);
