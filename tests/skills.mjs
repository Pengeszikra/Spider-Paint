import { readFileSync } from 'node:fs';
// The modeling skills over MCP: the modeling_skill tool, the skill:// resources, the prompts, the instructions' note.
import assert from 'node:assert/strict';
import { handleMcp } from '../mcp/http.js';
import { handleWorkshopMcp } from '../mcp/workshop-app.js';

const call = async (method, params) => (await handleMcp({ jsonrpc: '2.0', id: 1, method, params }, {})).result;
const init = await call('initialize', {});
assert.match(init.instructions, /modeling_skill/);
assert.ok(init.capabilities.prompts);
const list = (await call('tools/call', { name: 'modeling_skill', arguments: {} })).content[0].text;
for (const n of ['low-poly-modeling', 'hard-surface-modeling', 'geometry-validation', 'face-materials']) assert.ok(list.includes(n), n);
assert.ok(!/\n- spi3der:/.test(list), 'the plugin skill is not a modeling skill');
const one = (await call('tools/call', { name: 'modeling_skill', arguments: { name: 'low-poly-modeling' } })).content[0].text;
assert.match(one, /## Workflow/);
assert.match(one, /## Shared constraints/);
const bad = await call('tools/call', { name: 'modeling_skill', arguments: { name: 'nope' } });
assert.equal(bad.isError, true);
const prompts = (await call('prompts/list')).prompts;
assert.equal(prompts.length, 13);
const p = await call('prompts/get', { name: 'mesh-topology', arguments: { brief: 'a chair' } });
assert.match(p.messages[0].content.text, /a chair/);
const res = (await call('resources/list')).resources.filter((r) => r.uri.startsWith('skill://'));
assert.equal(res.length, 13);
assert.match((await call('resources/read', { uri: 'skill://face-materials' })).contents[0].text, /Face Materials/);
const w = await handleWorkshopMcp({ jsonrpc: '2.0', id: 2, method: 'prompts/list' }, { origin: 'x', fetchText: async () => '' });
assert.equal(w.result.prompts.length, 13);
const wi = await handleWorkshopMcp({ jsonrpc: '2.0', id: 3, method: 'initialize', params: {} }, { origin: 'x', fetchText: async () => '' });
assert.match(wi.result.instructions, /modeling_skill/);
// the Cloud Run image must hold the skills: an ignore file cannot let a path back in under an excluded parent folder, so a bare
// `plugins` line (with `!plugins/spider-paint/skills` after it) leaves the server without a single skill
for (const f of ['.dockerignore', '.gcloudignore']) {
  const lines = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').split('\n').map((l) => l.trim());
  assert.ok(!lines.includes('plugins') && !lines.includes('plugins/'), `${f}: a bare plugins line shuts the skills out of the image`);
  assert.ok(lines.includes('!plugins/spider-paint') && lines.includes('!plugins/spider-paint/skills'), `${f}: the skills folder is let back in, parent first`);
}
console.log('skills ok: 13 skills as a tool, resources and prompts');
