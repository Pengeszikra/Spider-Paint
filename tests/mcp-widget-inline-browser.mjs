// Headless Chromium test of the MCP App widget with the inline native editor (srcdoc), in a host that
// sandboxes the widget like Claude: allow-scripts without allow-same-origin, so no nested frame to
// https://spider-paint.vercel.app is needed. The host answers ui/initialize, sends a tool-result with a cube and
// records the widget's tools/call messages. Passes when the native editor reports the scene rendered.
//   node tests/mcp-widget-inline-browser.mjs      (needs a chromium via Playwright, like tests/smoke.mjs)
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { widgetHTML } from '../mcp/workshop-widget.js';

const host = `<!doctype html><html><body style="margin:0">
<iframe id="w" sandbox="allow-scripts" style="width:900px;height:730px;border:0"></iframe>
<script>
const calls = [];
window.__calls = calls;
const w = document.getElementById('w');
addEventListener('message', (e) => {
  if (e.source !== w.contentWindow) return;
  const m = e.data;
  if (!m || m.jsonrpc !== '2.0') return;
  if (m.method === 'ui/initialize') {
    w.contentWindow.postMessage({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2026-01-26', hostInfo: { name: 'TestHost', version: '1' }, hostCapabilities: { downloadFile: {} } } }, '*');
  } else if (m.method === 'ui/notifications/initialized') {
    w.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { structuredContent: {
      trace_id: 'inline-browser', session_id: 'c'.repeat(40), revision: 0, baseScene: null,
      steps: [{ tool: 'view', args: { studio: false } }, { tool: 'add_box', args: { name: 'Cube', size: [1, 1, 1], at: [0, 0.5, 0], color: '#44aaff' } }, { tool: 'add_character', args: { name: 'Cap', character: 'crew.captain', at: [1.5, 0, 0] } }] } } }, '*');
  } else if (m.method === 'tools/call') {
    calls.push(m.params);
    const r = m.params.name === 'workshop_publish' ? { revision: (m.params.arguments.revision || 0) + 1 } : m.params.name === 'workshop_poll' ? { pending: null } : { ok: true };
    w.contentWindow.postMessage({ jsonrpc: '2.0', id: m.id, result: { structuredContent: r } }, '*');
  } else if (m.method === 'ui/download-file') {
    window.__downloads = [...(window.__downloads || []), m.params];
    w.contentWindow.postMessage({ jsonrpc: '2.0', id: m.id, result: { isError: false } }, '*');
  } else if (m.id) {
    w.contentWindow.postMessage({ jsonrpc: '2.0', id: m.id, result: {} }, '*');
  }
});
fetch('/widget').then((r) => r.text()).then((t) => { w.srcdoc = t; });
</script></body></html>`;

const server = createServer((req, res) => {
  if (req.url === '/widget') return res.writeHead(200, { 'content-type': 'text/html' }).end(widgetHTML);
  if (req.url === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(host);
  res.writeHead(404).end();
}).listen(0);
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const phases = () => page.evaluate(() => window.__calls.filter((c) => c.name === 'report_widget_event').map((c) => c.arguments.phase + (c.arguments.reason ? ':' + c.arguments.reason : '')));
  let seen = [];
  for (let i = 0; i < 120 && !seen.some((p) => p.startsWith('widget_rendered')); i++) { await page.waitForTimeout(500); seen = await phases(); }
  console.log('phases', seen.join(' | '));
  const publishes = await page.evaluate(() => window.__calls.filter((c) => c.name === 'workshop_publish').map((c) => c.arguments.scene?.objects?.map((o) => o.name)));
  console.log('published', JSON.stringify(publishes));
  assert.ok(seen.some((p) => p.startsWith('native_boot')), 'the inline native editor booted inside the sandboxed widget');
  assert.ok(seen.includes('native_editor_ready'), 'native editor ready: ' + errors.slice(0, 5).join(' / '));
  assert.ok(seen.includes('widget_rendered'), 'native scene confirmed');
  assert.ok(publishes.flat().includes('Cap.body'), 'add_character runs in the widget (its packed character library) and the character reaches the native editor');
  assert.ok(!seen.some((p) => p.startsWith('native_boot_error')), 'no boot error');
  // the view step: the launch steps turned the studio light off, and the native editor reports its switches back
  const views = () => page.evaluate(() => window.__calls.filter((c) => c.name === 'workshop_publish').map((c) => c.arguments.scene?.view));
  const lastView = async () => (await views()).at(-1);
  assert.equal((await lastView())?.studio, false, 'the view step of the launch reached the native switches');
  // the host calls the view's own tool: apply_steps with a view step sets the switches in the live editor
  const applied = await page.evaluate(() => new Promise((done) => {
    addEventListener('message', (e) => { if (e.data?.id === 'app-1') done(e.data); });
    w.contentWindow.postMessage({ jsonrpc: '2.0', id: 'app-1', method: 'tools/call', params: { name: 'apply_steps', arguments: { steps: [{ tool: 'view', args: { studio: true, edges: true, light: false } }] } } }, '*');
  }));
  const appliedText = applied.result?.content?.[0]?.text ?? JSON.stringify(applied);
  assert.ok(!applied.result?.isError && JSON.parse(appliedText).changed, 'apply_steps view: ' + appliedText.slice(0, 300));
  let v = null;
  for (let i = 0; i < 40; i++) { v = await lastView(); if (v?.studio === true && v?.edges === true && v?.light === false) break; await page.waitForTimeout(250); }
  assert.deepEqual([v?.studio, v?.edges, v?.light], [true, true, false], 'the live editor follows the view step: ' + JSON.stringify(v));
  // a human turning a switch is published too, so the agent reads the switches as they are
  const native = page.frames().find((f) => f.name() === 'native' || f.url() === 'about:srcdoc' && f.parentFrame()?.parentFrame());
  assert.ok(native, 'the native editor frame');
  await native.evaluate(() => document.getElementById('studio').click());
  for (let i = 0; i < 40; i++) { v = await lastView(); if (v?.studio === false) break; await page.waitForTimeout(250); }
  assert.equal(v?.studio, false, 'the studio switch of the editor reaches the shared scene');
  assert.equal(await native.evaluate(() => KEYMAP.k), 'ruler', 'K is the ruler, not the studio light');
  console.log('view switches over the widget: OK');
  // /download in the embedded editor: the file goes to the chat app (ui/download-file), not to a blocked browser download
  await native.evaluate(() => document.getElementById('sceneDown').click());
  let dl = null;
  for (let i = 0; i < 40 && !dl; i++) ((dl = await page.evaluate(() => window.__downloads?.[0] ?? null)), await page.waitForTimeout(150));
  assert.ok(dl, 'the host got a ui/download-file request');
  const res = dl.contents[0].resource;
  assert.match(res.uri, /^file:\/\/\/[\w. -]+\.3draft$/, res.uri);
  assert.equal(res.mimeType, 'application/json');
  const file = JSON.parse(res.text);
  assert.equal(file.format, '3draft-scene');
  assert.ok(file.objects.some((o) => o.name === 'Cube'), 'the scene itself');
  let noteText = '';
  for (let i = 0; i < 20 && !/handed to the chat app/.test(noteText); i++) ((noteText = await native.evaluate(() => document.getElementById('live')?.textContent ?? '')), await page.waitForTimeout(150));
  assert.match(noteText, /handed to the chat app/, 'the editor says where it went: ' + noteText);
  console.log('/download hands the file to the chat app: OK');
  await page.screenshot({ path: '/tmp/inline-widget.png' });
  console.log('inline widget browser test passed');
} finally {
  await browser.close();
  server.close();
}
