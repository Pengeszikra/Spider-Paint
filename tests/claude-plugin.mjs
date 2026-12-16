// Claude plugin package: marketplace, manifest, MCP config and skill stay consistent.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const json = p => JSON.parse(readFileSync(new URL(p, root), 'utf8'));

const market = json('.claude-plugin/marketplace.json');
assert.equal(market.name, 'spider-paint');
assert.ok(market.owner?.name, 'marketplace owner');
const entry = market.plugins.find(p => p.name === 'spider-paint');
assert.ok(entry, 'marketplace lists spider-paint');
const dir = entry.source.replace(/^\.\//, '').replace(/\/?$/, '/');

const manifest = json(dir + '.claude-plugin/plugin.json');
assert.equal(manifest.name, 'spider-paint');
assert.match(manifest.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
assert.equal(entry.version, manifest.version, 'marketplace and manifest versions match');
const pkg = json('package.json');
assert.equal(manifest.version, pkg.version, 'the plugin version is the package.json version (npm run bump writes it)');
assert.equal(json('plugin.json').version, pkg.version, 'plugin.json carries the package.json version');

const mcp = json(dir + '.mcp.json').mcpServers['spider-paint'];
assert.equal(mcp.type, 'http');
const legacy = json('mcp.json').mcpServers['spider-paint'];
assert.equal(mcp.url, legacy.url, 'Claude and OpenAI packages point to the same MCP endpoint');

const skillPath = new URL(dir + 'skills/spider-paint/SKILL.md', root);
assert.ok(existsSync(skillPath), 'skill exists');
const skill = readFileSync(skillPath, 'utf8');
const front = skill.match(/^---\n([\s\S]*?)\n---\n/);
assert.ok(front, 'skill frontmatter');
assert.match(front[1], /^name: spider-paint$/m);
assert.match(front[1], /^description: .{40,}/m);

// Every tool the skill tells Claude to call must exist on the server.
const sources = ['mcp/workshop-app.js', 'mcp/http.js'].map(p => readFileSync(new URL(p, root), 'utf8')).join('\n');
for (const tool of ['open_workshop', 'workshop_state', 'workshop_edit', 'build_model', 'build_story', 'sky_scene', 'sky_guide', 'find', 'examples', 'debug_trace'])
  assert.ok(sources.includes(`'${tool}'`), `server defines ${tool}`);

console.log('spider-paint Claude plugin package: OK');

// The Claude directory's policy check: no install steps, shell or package-manager commands, variables, settings or
// credentials file names, agent files, hook names, character codes or web addresses in the plugin's text (web addresses
// only in the manifest's and the MCP config's link fields). The check matches words, so this one does too.
{
  const { readdirSync, statSync } = await import('node:fs');
  const files = [];
  const walk = (d) => {
    for (const n of readdirSync(new URL(d, root))) {
      const p = d + n;
      if (statSync(new URL(p, root)).isDirectory()) walk(p + '/');
      else if (/\.(md|json|txt)$/i.test(n)) files.push(p);
    }
  };
  walk(dir);
  const banned = [
    [/https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|app|io|org|net|dev|run)\b|[\w.+-]+@[\w-]+\.[a-z]{2,}/i, 'a web address'],
    [/\b(?:npm|npx|pnpm|yarn|pip|cargo|brew|apt|curl|wget|git clone|deno)\b/i, 'a package manager or shell command'],
    [/\$[A-Z_]{2,}|\$\{[^}]+\}/, 'a variable'],
    [/\.mcp\.json|plugin\.json|marketplace\.json|settings\.json|\.env\b|credentials|CLAUDE\.md|AGENTS\.md/i, 'a settings, credentials or agent file'],
    [/\b(?:SessionStart|PreToolUse|PostToolUse|UserPromptSubmit)\b|--allowedTools|\/plugin (?:install|marketplace)/, 'a hook, option or install step'],
    [/&#\d+;|&[a-z]+;|window\.top/i, 'a character code or address-like code'],
    [/\]\([^)]*\s[^)]*\)/, 'a link that is not plain [text](target)'],
  ];
  const linkFields = new Set(['homepage', 'url', 'repository', 'privacyPolicyUrl']);
  for (const f of files) {
    let text = readFileSync(new URL(f, root), 'utf8');
    if (f.endsWith('.json')) {
      // link fields may hold addresses: drop them before the check
      const strip = (v, k) => (typeof v === 'string' ? (linkFields.has(k) ? '' : v) : Array.isArray(v) ? v.map((x) => strip(x)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([kk, x]) => [kk, strip(x, kk)])) : v);
      text = JSON.stringify(strip(JSON.parse(text)));
    }
    for (const [re, what] of banned) {
      const m = text.match(re);
      assert.ok(!m, `${f}: ${what} (“${m?.[0]}”) would fail the directory policy`);
    }
  }
  console.log(`spider-paint Claude plugin text: ${files.length} files pass the directory policy words`);
}
