import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const source = readFileSync(new URL('../src/tutorial-keycast.js', import.meta.url), 'utf8');

test('the keycast script is loaded and switched by a command', () => {
  assert.ok(html.includes('src="./src/tutorial-keycast.js"'));
  assert.ok(html.includes("names: ['keycast']"));
});

test('only the embedded workshop starts in the existing Zen mode', () => {
  assert.ok(html.includes("window.parent !== window && new URLSearchParams(location.search).has('workshop')"));
  assert.ok(html.includes('if (WORKSHOP_EMBED) toggleZen(true);'));
  assert.ok(html.includes("if (document.body.classList.contains('zen')) return void toggleZen(false)"));
});

test('keycast is opt-in, passive, click-through and persists its toggle state', () => {
  const handlers = new Map();
  const data = new Map();
  const nodes = [];
  const make = () => {
    const attrs = new Map();
    const classes = new Set();
    const listeners = new Map();
    return {
      attrs, listeners, children: [], textContent: '',
      classList: {
        toggle(name, forced) {
          const on = forced === undefined ? !classes.has(name) : forced;
          if (on) classes.add(name);
          else classes.delete(name);
          return on;
        },
        add(name) { classes.add(name); },
        remove(name) { classes.delete(name); },
        contains(name) { return classes.has(name); }
      },
      addEventListener(type, cb) { listeners.set(type, cb); },
      setAttribute(name, value) { attrs.set(name, value); },
      replaceChildren(...next) { this.children = next; }
    };
  };
  const body = make();
  const head = make();
  const document = {
    head, body,
    createElement(name) { const node = make(); node.tag = name; nodes.push(node); return node; },
    getElementById() { return null; }
  };
  body.append = (...x) => { body.children.push(...x); };
  head.append = (...x) => { head.children.push(...x); };
  const context = {
    globalThis: null,
    document, navigator: { platform: 'MacIntel' },
    localStorage: {
      getItem(k) { return data.get(k) ?? null; },
      setItem(k, v) { data.set(k, v); }
    },
    window: { addEventListener(name, fn) { handlers.set(name, fn); } },
    clearTimeout() {},
    setTimeout() { return 1; }
  };
  context.globalThis = context;
  runInNewContext(source, context);
  const keycast = context.spiderKeycast;
  assert.ok(keycast, 'globalThis.spiderKeycast');
  const overlay = body.children.find(node => node.id === 'tutorialKeycast');
  assert.ok(overlay);
  assert.equal(keycast.get(), false);
  assert.equal(overlay.classList.contains('visible'), false);
  keycast.set(true);
  assert.equal(keycast.get(), true);
  assert.equal(data.get('spider-paint.tutorial'), '1');

  handlers.get('keydown')({
    key: 'g', repeat: false, isComposing: false,
    ctrlKey: false, altKey: false, shiftKey: false, metaKey: true
  });
  assert.equal(Array.from(overlay.children, node => node.textContent).join(' + '), '⌘ + G');
  assert.equal(overlay.classList.contains('visible'), true);
  handlers.get('blur')();
  assert.equal(overlay.classList.contains('visible'), false);
  keycast.set(false);
  assert.equal(data.get('spider-paint.tutorial'), '0');
  assert.equal(keycast.get(), false);
  assert.equal(source.includes('preventDefault'), false);
});
