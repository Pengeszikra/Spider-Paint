/* Tutorial keycast for spider-paint (/keycast, /tutorial).
 * Deliberately passive: it never prevents default keys, never consumes an event, and draws click-through.
 * A row at the top of the view: the newest action stays in the middle, the three before it step to the left and fade
 * slowly. Actions: key presses (with Ctrl / Alt / Shift / Cmd), clicks (left, right, middle, double), a drag, the wheel,
 * a tap and a drag on a touch screen, the HUD's keys by their names, a command typed in the Enter box, and the mouse
 * moved after a key (the move that drives G, E, R, S…), once, not every move.
 */
(() => {
  'use strict';
  const style = document.createElement('style');
  style.textContent = `
    #tutorialKeycast { position: fixed; z-index: 2147483000; left: 50%; top: clamp(46px, 7vh, 76px); width: 0; height: 0;
      pointer-events: none !important; user-select: none !important; -webkit-user-select: none !important; touch-action: none;
      opacity: 0; transition: opacity 1.2s ease; }
    #tutorialKeycast.visible { opacity: 1; transition: opacity 0.15s ease; }
    #tutorialKeycast .row { position: absolute; right: 0; top: 0; display: flex; align-items: center; gap: 12px;
      transition: transform 0.22s ease; white-space: nowrap; }
    #tutorialKeycast .act { display: flex; align-items: center; gap: 5px; transition: opacity 0.9s ease, filter 0.9s ease;
      font: 600 clamp(16px, 2.4vw, 26px)/1.2 ui-monospace, 'SF Mono', Menlo, Consolas, monospace; color: #fff;
      text-shadow: 0 1px 3px #000c; }
    #tutorialKeycast .act[data-age="1"] { opacity: 0.55; }
    #tutorialKeycast .act[data-age="2"] { opacity: 0.3; filter: blur(0.3px); }
    #tutorialKeycast .act[data-age="3"] { opacity: 0.14; filter: blur(0.6px); }
    #tutorialKeycast .cap { padding: 2px 9px; border-radius: 6px; border: 1px solid #ffffff66; background: #0009;
      box-shadow: 0 2px 0 #ffffff33; }
    #tutorialKeycast .do { padding: 3px 10px; border-radius: 999px; background: #0009; border: 1px solid #5fd4d980;
      color: #bff4f6; font-weight: 500; font-size: 0.78em; }
    #tutorialKeycast .n { font-size: 0.62em; color: #ffffffb0; font-weight: 500; }
    @media (prefers-reduced-motion: reduce) { #tutorialKeycast, #tutorialKeycast .row, #tutorialKeycast .act { transition: none; } }
  `;
  document.head.append(style);
  const box = document.createElement('div');
  box.id = 'tutorialKeycast';
  box.setAttribute('aria-hidden', 'true');
  const row = document.createElement('div');
  row.className = 'row';
  box.append(row);
  document.body.append(box);

  let enabled = false;
  let hideTimer = 0;
  const KEEP = 4; // the newest and the three before it
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const mods = (e) => [e.ctrlKey && (mac ? '⌃' : 'Ctrl'), e.altKey && (mac ? '⌥' : 'Alt'), e.shiftKey && (mac ? '⇧' : 'Shift'), e.metaKey && (mac ? '⌘' : 'Cmd')].filter(Boolean);
  const KNOWN = { ' ': 'Space', Escape: 'Esc', Backspace: '⌫', Delete: 'Del', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: '↵', Tab: '⇥', PageUp: 'PgUp', PageDown: 'PgDn' };
  const keyName = (e) => (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Dead', 'Process'].includes(e.key) ? null : KNOWN[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key));

  // the row: the newest in the middle of the screen (the row's right end at the middle, moved right by half the newest)
  const place = () => {
    const acts = [...row.children];
    acts.forEach((a, i) => (a.dataset.age = String(acts.length - 1 - i)));
    const last = acts[acts.length - 1];
    row.style.transform = `translateX(${last ? last.offsetWidth / 2 : 0}px)`;
  };
  const show = () => {
    box.classList.add('visible');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => box.classList.remove('visible'), 2600); // (then all of it fades out slowly)
  };
  // one action: caps (keys) and / or a word (a mouse or touch action); the same again soon after counts up (×3)
  let lastSig = '', lastAt = 0, lastEl = null, lastN = 1;
  const push = (caps, word, { replace = false } = {}) => {
    if (!enabled) return;
    const sig = `${caps.join('+')}|${word ?? ''}`;
    const now = performance.now();
    if (replace && lastEl) lastEl.remove();
    else if (sig === lastSig && now - lastAt < 1400 && lastEl?.isConnected) {
      lastN++;
      lastAt = now;
      let n = lastEl.querySelector('.n');
      if (!n) lastEl.append((n = Object.assign(document.createElement('span'), { className: 'n' })));
      n.textContent = `×${lastN}`;
      return void show();
    }
    const el = document.createElement('span');
    el.className = 'act';
    for (const c of caps) el.append(Object.assign(document.createElement('span'), { className: 'cap', textContent: c }));
    if (word) el.append(Object.assign(document.createElement('span'), { className: 'do', textContent: word }));
    row.append(el);
    while (row.children.length > KEEP) row.firstElementChild.remove();
    lastSig = sig;
    lastAt = now;
    lastEl = el;
    lastN = 1;
    place();
    show();
  };

  // ---- keys
  let keyAt = 0; // (the last key: the mouse moved soon after it is shown once, as "move")
  let moveShown = true;
  const DRIVEN = new Set(['G', 'R', 'S', 'E', 'B', 'M', '6']); // move, turn, size, extrude, bevel / box select, place, lathe
  window.addEventListener('keydown', (e) => {
    if (!enabled || e.repeat || e.isComposing) return;
    const t = e.target;
    const typing = t instanceof HTMLInputElement && !/^(range|checkbox|radio|color|button)$/.test(t.type) || t instanceof HTMLTextAreaElement || t?.isContentEditable;
    if (typing) {
      // the Enter box: what was typed, when it is sent; the letters one by one are not shown
      if (e.key === 'Enter' && t.value?.trim()) push([], t.value.trim().slice(0, 40));
      else if (e.key === 'Escape') push(['Esc'], null);
      return;
    }
    const k = keyName(e);
    if (!k) return;
    push([...mods(e), k], null);
    keyAt = performance.now();
    moveShown = !DRIVEN.has(k); // (only the keys whose tool the mouse then drives)
  }, true);

  // ---- the mouse and touch
  let down = null; // { x, y, button, type, mods, dragged, label }
  const hudName = (t) => {
    const b = t?.closest?.('#gameHud button, #storyBar button');
    if (!b) return null;
    const txt = (b.querySelector('b')?.textContent || b.textContent || '').replace(/\s+/g, ' ').trim();
    return txt && txt.length <= 8 ? txt : null;
  };
  const stickName = (t) => (t?.closest?.('#gameHud .stick.l') ? 'left stick' : t?.closest?.('#gameHud .stick.r') ? 'right stick' : null);
  const pressWord = (d) => (d.type === 'touch' ? 'tap' : ['click', 'middle click', 'right click'][d.button] ?? 'click');
  let fingers = 0;
  window.addEventListener('pointerdown', (e) => {
    if (!enabled) return;
    if (e.pointerType === 'touch' && ++fingers === 2) return void push([], 'two fingers');
    if (down && e.pointerType === 'touch') return;
    moveShown = true;
    down = { x: e.clientX, y: e.clientY, button: e.button, type: e.pointerType, mods: mods(e), dragged: false, hud: hudName(e.target), stick: stickName(e.target) };
    if (down.hud) push([down.hud], e.pointerType === 'touch' ? 'tap' : null); // (a HUD key: shown by its name at once)
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (!enabled) return;
    if (down) {
      if (!down.dragged && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) {
        down.dragged = true;
        if (down.stick) push([], down.stick);
        else if (!down.hud) push(down.mods, down.button === 2 ? 'right drag' : down.button === 1 ? 'middle drag' : 'drag');
      }
      return;
    }
    // the mouse moved soon after a key (the move that drives the tool the key started): once
    if (!moveShown && e.pointerType === 'mouse' && performance.now() - keyAt < 4000 && (Math.abs(e.movementX) + Math.abs(e.movementY) > 2)) {
      moveShown = true;
      push([], 'move');
    }
  }, true);
  const up = (e) => {
    if (e.pointerType === 'touch') fingers = Math.max(0, fingers - 1);
    if (!enabled || !down) return;
    if (!down.dragged && !down.hud && !down.stick) push(down.mods, pressWord(down));
    down = null;
  };
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', (e) => ((fingers = 0), (down = null)), true);
  window.addEventListener('dblclick', () => enabled && lastSig.endsWith('|click') && push(lastEl ? [...lastEl.querySelectorAll('.cap')].map((c) => c.textContent) : [], 'double click', { replace: true }), true);
  let wheelAt = 0;
  window.addEventListener('wheel', (e) => {
    if (!enabled) return;
    const now = performance.now();
    if (now - wheelAt > 500) push(mods(e), e.deltaY < 0 ? 'scroll ↑' : 'scroll ↓');
    else show();
    wheelAt = now;
  }, { capture: true, passive: true });

  const off = () => {
    clearTimeout(hideTimer);
    box.classList.remove('visible');
    row.replaceChildren();
    lastEl = null;
    lastSig = '';
    down = null;
  };
  const set = (on) => {
    enabled = Boolean(on);
    if (!enabled) off();
    try {
      localStorage.setItem('spider-paint.tutorial', enabled ? '1' : '0');
    } catch {}
  };
  globalThis.spiderKeycast = { set, get: () => enabled };
  try {
    set(localStorage.getItem('spider-paint.tutorial') === '1');
  } catch {
    set(false);
  }
  window.addEventListener('blur', () => (down = null));
})();
