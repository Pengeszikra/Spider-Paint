import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const source = readFileSync(new URL('../src/tutorial-keycast.js', import.meta.url), 'utf8');

test('the keycast script is loaded and switched by a command', () => {
  assert.ok(html.includes('src="./src/tutorial-keycast.js"'));
  assert.ok(html.includes("names: ['keycast', 'tutorial']"));
});

test('only the embedded workshop starts in the existing Zen mode', () => {
  assert.ok(html.includes("window.parent !== window && new URLSearchParams(location.search).has('workshop')"));
  assert.ok(html.includes('if (WORKSHOP_EMBED) toggleZen(true);'));
  assert.ok(html.includes("if (document.body.classList.contains('zen')) return void toggleZen(false)"));
});

test('keycast is passive and click-through (its behaviour: tests/keycast-browser.mjs)', () => {
  assert.equal(source.includes('preventDefault'), false);
  assert.equal(source.includes('stopPropagation'), false);
  assert.ok(source.includes('pointer-events: none !important'));
  assert.ok(source.includes("localStorage.setItem('spider-paint.tutorial'"));
});
