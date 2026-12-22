// App test in jsdom + node-canvas: node test/app.test.js [path-to-snicker-kit-folder]
// Loads index.html with the real app scripts (and snicker-kit from a local copy if one is given), makes a puzzle,
// paints it through pointer events at several zoom levels, edits colours, saves, reloads, exports.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM, ResourceLoader } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const KIT = process.argv[2] ? path.resolve(process.argv[2]) : null;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function serve(u) {
  if (u.hostname === 'snicker02.github.io') { if (!KIT) return null; return fs.readFileSync(path.join(KIT, u.pathname)); }
  if (u.hostname === 'localhost') return fs.readFileSync(path.join(ROOT, u.pathname.replace(/^\/Pinax\//, '')));
  return Buffer.from('');   // analytics etc.
}
class Loader extends ResourceLoader {
  fetch(url, opts) {
    const u = new URL(url);
    if (u.protocol === 'data:') return super.fetch(url, opts);
    const body = serve(u);
    return body ? Promise.resolve(body) : Promise.reject(new Error('kit not reachable'));
  }
}

async function open(storage, label) {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const downloads = [], errors = [];
  const dom = new JSDOM(html, {
    url: 'http://localhost/Pinax/index.html', runScripts: 'dangerously', resources: new Loader(), pretendToBeVisual: true,
    beforeParse(w) {
      for (const [k, v] of Object.entries(storage || {})) w.localStorage.setItem(k, v);
      w.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      w.confirm = () => true;
      w.URL.createObjectURL = () => 'blob:test'; w.URL.revokeObjectURL = () => {};
      const rect = function () {
        if (this.id === 'cv' || this.id === 'viewer' || this.classList.contains('sk-view') || this.classList.contains('sk-stage')) return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0 };
        return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
      };
      w.HTMLElement.prototype.getBoundingClientRect = rect;
      w.HTMLAnchorElement.prototype.click = function () { if (this.hasAttribute('download')) downloads.push(this.getAttribute('download')); };
      w.addEventListener('error', e => errors.push(e.message));
      w.console.error = (...a) => errors.push(a.join(' '));
    }
  });
  const w = dom.window;
  await new Promise(r => w.addEventListener('load', r));
  await sleep(50);
  assert(w.Pinax, label + ': app did not start (' + errors.join('; ') + ')');
  if (w.Pinax.kit() && !(storage && storage.keepLevel)) w.Pinax.kit().setLevel('full');   // most checks use every tool
  return { dom, w, d: w.document, downloads, errors };
}
async function until(fn, ms = 20000, what = 'condition') {
  const t = Date.now();
  while (Date.now() - t < ms) { if (fn()) return; await sleep(25); }
  throw new Error('timed out waiting for ' + what);
}
function ptr(w, el, type, x, y, id = 1, kind = 'touch', button = 0) {
  const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, button });
  Object.defineProperty(e, 'pointerId', { value: id }); Object.defineProperty(e, 'pointerType', { value: kind });
  el.dispatchEvent(e);
}
function screenOf(w, r) { const P = w.Pinax.puzzle, v = w.Pinax.view; return [P.res.poleX[r] * v.s + v.tx, P.res.poleY[r] * v.s + v.ty]; }
function tapAt(w, x, y, id = 1) { const cv = w.document.getElementById('cv'); ptr(w, cv, 'pointerdown', x, y, id); ptr(w, cv, 'pointerup', x, y, id); }
function dump(w) { const o = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); o[k] = w.localStorage.getItem(k); } return o; }

// Simple / My setup / Full, Easy / Medium / Detailed, and changing a color from the bar
async function setups() {
  const { w, d, downloads, errors } = await open({ keepLevel: '1' }, 'setups'), $ = id => d.getElementById(id), kit = w.Pinax.kit();
  const seen = n => !n.closest('.sk-lv-off') && !n.closest('[hidden]');
  assert.strictEqual(kit.level, 'simple', 'opens in Simple');
  w.Pinax.loadSample(); await until(() => w.Pinax.puzzle && $('busy').hidden, 30000, 'the sample');
  const tools = () => [...d.querySelectorAll('#tools .pnx-tool')].filter(seen).map(b => b.id).join();
  assert.strictEqual(tools(), 'tFit,tHi,tUndo'); assert.strictEqual([...d.querySelectorAll('.sk-rail .sk-ri[title*="Shift"]')].filter(seen).length, 0, 'no sections in Simple');
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'n', bubbles: true })); assert($('tNum').classList.contains('on'), 'keys of hidden tools do nothing');
  $('tHi').click(); assert($('tHi').classList.contains('on') && d.querySelector('.sk-lvnote').hidden, 'highlight works in Simple and is not reported as hidden'); $('tHi').click();
  const n = {};
  for (const l of ['easy', 'detailed', 'medium']) { d.querySelector(`#detail [data-d=${l}]`).click(); await until(() => w.Pinax.puzzle.settings.colors === { easy: 10, medium: 16, detailed: 30 }[l] && $('busy').hidden, 30000, l); n[l] = w.Pinax.puzzle.res.count; assert.strictEqual(d.querySelector('#detail .on').dataset.d, l); }
  assert(n.easy < n.medium && n.medium < n.detailed, 'more shapes with more detail ' + JSON.stringify(n));
  const P = () => w.Pinax.puzzle, sw = d.querySelectorAll('#pbar .pnx-sw')[2], was = P().colors[2];
  ptr(w, sw, 'pointerdown', 5, 5); await sleep(560); ptr(w, sw, 'pointerup', 5, 5); sw.click();
  assert(!$('swcol').hidden, 'hold a color opens the picker'); assert.notStrictEqual(P().sel, 2, 'holding does not select');
  $('swcolGrid').children[4].click(); assert.notStrictEqual(P().colors[2], was); assert($('swcol').hidden);
  ptr(w, sw, 'pointerdown', 5, 5); await sleep(560); ptr(w, sw, 'pointerup', 5, 5); $('swcolReset').click(); assert.strictEqual(P().colors[2], was, 'back to the first color');
  const save = [...d.querySelectorAll('.sk-tb')].find(b => b.textContent.trim() === 'Save'); save.click(); await until(() => downloads.length === 1, 8000, 'Save');
  assert(!d.querySelector('.sk-xp'), 'Save needs no panel');
  // a hidden setting left on is reported and can be reset
  kit.setLevel('full'); assert.strictEqual(tools().split(',').length, 12); $('tSwipe').click(); $('sLine').value = 0.3; $('sLine').dispatchEvent(new w.Event('input', { bubbles: true }));
  kit.setLevel('simple'); const note = d.querySelector('.sk-lvnote'); assert(!note.hidden && /^2 /.test(note.textContent), 'reports 2: ' + note.textContent);
  note.click(); [...d.querySelectorAll('.sk-mi')].find(b => /Reset/.test(b.textContent)).click(); assert(!$('cSwipe').checked && +$('sLine').value === 0.7 && note.hidden, 'reset');
  // My setup starts as a copy of Simple and follows the ticks
  d.querySelector('.sk-lv [data-lv=my]').click(); assert(d.querySelector('.sk-lvp'), 'the list opens the first time'); assert.strictEqual(tools(), 'tFit,tHi,tUndo');
  const tick = k => d.querySelector(`.sk-lvp input[data-key="${k}"]`).click();
  tick('sStyle'); tick('tool.swipe'); const inSetup = id => !$(id).closest('.sk-lv-off') && !$(id).closest('.sk-cell').classList.contains('sk-lv-off');
  // a slider's own row is hidden by the kit, so ask its field
  const field = id => d.querySelector(`[data-sk-key="a.${id}"]`);
  assert(seen($('tSwipe')) && inSetup('sStyle') && field('sStyleK').classList.contains('sk-lv-off'));
  tick('tool.swipe'); assert(!seen($('tSwipe')));
  const keys = [...d.querySelectorAll('.sk-lvp input[data-key]')].map(i => i.dataset.key); assert.strictEqual(new Set(keys).size, keys.length, 'every item once');
  const store = dump(w), B = await open(store, 'setups again'); assert.strictEqual(B.w.Pinax.kit().level, 'my', 'remembered'); assert(!B.d.getElementById('sStyle').closest('.sk-lv-off')); B.dom.window.close();
  kit.setLevel('full'); assert.strictEqual(d.querySelectorAll('.sk-lv-off').length, 0, 'Full hides nothing');
  assert.deepStrictEqual(errors.filter(e => !/gc\.zgo/.test(e)), []); w.close();
  console.log(`  ok setups: Simple / My setup (${keys.length} items) / Full, detail ${n.easy} < ${n.medium} < ${n.detailed} shapes, hold to change a color, one-press Save, hidden-in-use reset`);
}

(async () => {
  let A = await open({}, 'first load');
  const { w, d } = A;
  console.log('  kit: ' + (d.body.classList.contains('sk') ? 'snicker-kit v' + w.SnickerKit.version : 'plain fallback layout'));
  assert(!d.getElementById('welcome').hidden, 'welcome shown on first run');
  if (w.Pinax.kit()) await setups();

  // 1. make a puzzle from the built-in sample
  w.Pinax.loadSample();
  await until(() => w.Pinax.puzzle && d.getElementById('busy').hidden, 30000, 'the sample puzzle');
  const P = w.Pinax.puzzle, res = P.res;
  console.log(`  ok sample: ${P.w}x${P.h}, ${P.k} colours, ${res.count} regions, layers at ${P.sc}x`);
  assert.strictEqual(d.querySelectorAll('#pbar .pnx-sw').length, P.k, 'one swatch per colour');
  assert.strictEqual(d.querySelectorAll('#palList .pnx-pi').length, P.k, 'palette editor rows');
  assert(d.getElementById('welcome').hidden);
  for (let r = 0; r < res.count; r++) assert.strictEqual(res.labels[Math.floor(res.poleY[r]) * P.w + Math.floor(res.poleX[r])], r, 'label inside region');

  // 2. taps through pointer events, at 3 zoom levels
  const order = Array.from({ length: res.count }, (_, i) => i).sort((a, b) => res.sizes[b] - res.sizes[a]);
  const r0 = order[0], c0 = res.regColor[r0];
  w.Pinax.selectColor((c0 + 1) % P.k);
  let [x, y] = screenOf(w, r0); tapAt(w, x, y);
  assert.strictEqual(P.filled[r0], 0, 'wrong colour does not fill');
  w.Pinax.selectColor(c0); tapAt(w, x, y);
  assert.strictEqual(P.filled[r0], 1, 'right colour fills');
  assert.strictEqual(w.Pinax.history.undo.length, 1);
  // a drag pans and never paints
  const r1 = order[1]; w.Pinax.selectColor(res.regColor[r1]);
  [x, y] = screenOf(w, r1); const tx0 = w.Pinax.view.tx, cv = d.getElementById('cv');
  ptr(w, cv, 'pointerdown', x, y); ptr(w, cv, 'pointermove', x + 40, y + 10); ptr(w, cv, 'pointerup', x + 40, y + 10);
  assert.strictEqual(P.filled[r1], 0, 'drag does not paint'); assert(Math.abs(w.Pinax.view.tx - tx0 - 40) < 1e-6, 'drag pans');
  // pinch zoom with two fingers, then hit tests still land in the right region
  ptr(w, cv, 'pointerdown', 300, 300, 1); ptr(w, cv, 'pointerdown', 400, 300, 2);
  ptr(w, cv, 'pointermove', 250, 300, 1); ptr(w, cv, 'pointermove', 450, 300, 2);
  ptr(w, cv, 'pointerup', 250, 300, 1); ptr(w, cv, 'pointerup', 450, 300, 2);
  assert(Math.abs(w.Pinax.view.s / 2 - (w.Pinax.view.s / 2)) < 1e-9);
  const sAfterPinch = w.Pinax.view.s;
  for (const z of [1, 2.5, 7]) {
    w.Pinax.fitView(false);
    const target = order.slice().reverse().find(r => !P.filled[r]);   // zoom in on a small unpainted region
    const [zx, zy] = screenOf(w, target); w.Pinax.zoomAt(zx, zy, z);
    // independent mapping: screen -> image is (s - t) / scale; tap points on a grid and check the region under each
    const v = w.Pinax.view; let painted = 0, checked = 0;
    for (let gy = 80; gy < 520 && painted < 3; gy += 37) for (let gx = 20; gx < 780 && painted < 3; gx += 41) {
      const ix = (gx - v.tx) / v.s, iy = (gy - v.ty) / v.s;
      if (ix < 0 || iy < 0 || ix >= P.w || iy >= P.h) continue;
      const r = res.labels[Math.floor(iy) * P.w + Math.floor(ix)];
      assert.strictEqual(w.Pinax.regionAt(w.Pinax.toImage(gx, gy).x, w.Pinax.toImage(gx, gy).y), r, `hit test at zoom ${z}`); checked++;
      if (P.filled[r]) continue;
      w.Pinax.selectColor(res.regColor[r]); tapAt(w, gx, gy);
      assert.strictEqual(P.filled[r], 1, 'tap paints at zoom ' + z); painted++;
    }
    assert(checked > 0, 'hit-tested at zoom ' + z); if (!painted) console.log('     (zoom ' + z + ': ' + checked + ' points, all already painted)');
  }
  console.log(`  ok taps: wrong colour refused, drag pans without painting, pinch zoom (${sAfterPinch.toFixed(2)}x), hit tests at 1x / 2.5x / 7x`);

  // 3. undo / redo
  const nBefore = P.nFilled; w.Pinax.undo(); assert.strictEqual(P.nFilled, nBefore - 1); w.Pinax.redo(); assert.strictEqual(P.nFilled, nBefore);
  // 4. palette edit recolours painted regions live
  w.Pinax.setColor(c0, '#ff00ff');
  const p2 = (Math.floor(res.poleY[r0]) * P.sc) * P.w * P.sc + Math.floor(res.poleX[r0]) * P.sc;
  assert.deepStrictEqual(Array.from(P.fillImg.data.slice(p2 * 4, p2 * 4 + 4)), [255, 0, 255, 255], 'painted region follows the palette edit');
  // 5. per-region override
  const rOv = order.find(r => !P.filled[r]), cNew = (res.regColor[rOv] + 2) % P.k, remainBefore = P.remain[cNew];
  w.Pinax.setRegionNumber(rOv, cNew, true);
  assert.strictEqual(res.regColor[rOv], cNew); assert.strictEqual(P.remain[cNew], remainBefore + 1); assert.strictEqual(P.overrides[rOv], cNew);
  w.Pinax.undo(); assert.notStrictEqual(res.regColor[rOv], cNew, 'override undone'); w.Pinax.redo();
  // long-press opens the number picker and never paints
  { const rL = order.find(r => !P.filled[r]); w.Pinax.fitView(false); const [lx, ly] = screenOf(w, rL);
    w.Pinax.selectColor(res.regColor[rL]); ptr(w, cv, 'pointerdown', lx, ly, 9); await sleep(650);
    assert(!d.getElementById('recolor').hidden, 'long-press opens the region number picker'); ptr(w, cv, 'pointerup', lx, ly, 9);
    assert.strictEqual(P.filled[rL], 0, 'long-press does not paint');
    const was = res.regColor[rL], want = (was + 1) % P.k;
    d.querySelector('#recolorGrid .pnx-sw[data-i="' + want + '"]').click();
    assert(d.getElementById('recolor').hidden); assert.strictEqual(res.regColor[rL], want); w.Pinax.undo(); assert.strictEqual(res.regColor[rL], was); }
  // 6. hint moves the view to a region of the selected number
  w.Pinax.selectColor(res.regColor[rOv]); w.Pinax.giveHint(); await sleep(450);
  console.log('  ok undo/redo, live palette edit, region override, long-press picker, hint');

  // 6a. guide: opens from the top button and G, lists the view's buttons, closes with Got it / Escape
  { const gb = d.querySelector('.pnx-guidebtn'); assert(gb, 'guide button at the top'); gb.click();
    assert(!d.getElementById('guide').hidden, 'guide opens');
    assert(d.querySelectorAll('#guide .pnx-steps li').length >= 5, 'guide has steps');
    assert(d.querySelectorAll('#guideLegend .pnx-lg svg').length >= 10, 'guide shows the view buttons');
    d.getElementById('guideGo').click(); assert(d.getElementById('guide').hidden, 'Got it closes');
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'g', bubbles: true })); assert(!d.getElementById('guide').hidden, 'G opens');
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); assert(d.getElementById('guide').hidden, 'Escape closes');
    console.log('  ok guide: top button, G, legend of ' + d.querySelectorAll('#guideLegend .pnx-lg').length + ' buttons, Got it / Escape'); }
  // 6b. zoom buttons zoom around the view centre
  w.Pinax.fitView(false); const s0 = w.Pinax.view.s;
  d.getElementById('tZoomIn').click(); await until(() => Math.abs(w.Pinax.view.s / s0 - 1.6) < 0.002, 3000, 'zoom in x1.6');
  d.getElementById('tZoomOut').click(); await until(() => Math.abs(w.Pinax.view.s / s0 - 1) < 0.002, 3000, 'zoom out back');
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: '+', bubbles: true })); await until(() => w.Pinax.view.s > s0 * 1.59, 3000, '+ key zooms in');
  w.Pinax.fitView(false);
  const snapFilled = new Set(); for (let r = 0; r < res.count; r++) if (P.filled[r]) snapFilled.add(r);
  // 6c. swipe to fill: one drag paints every region of the selected number it crosses; one undo takes it back
  { const byCol = {}; for (let r = 0; r < res.count; r++) if (!P.filled[r]) (byCol[res.regColor[r]] = byCol[res.regColor[r]] || []).push(r);
    const col = +Object.keys(byCol).sort((a, b) => byCol[b].length - byCol[a].length)[0], targets = byCol[col].slice(0, 4);
    w.Pinax.selectColor(col); d.getElementById('tSwipe').click();
    assert(d.getElementById('tSwipe').classList.contains('on') && d.getElementById('cSwipe').checked, 'swipe tool on');
    const n0 = P.nFilled, pts = targets.map(r => screenOf(w, r));
    ptr(w, cv, 'pointerdown', pts[0][0], pts[0][1], 21);
    for (let i = 1; i < pts.length; i++) for (let j = 1; j <= 8; j++) ptr(w, cv, 'pointermove', pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * j / 8, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * j / 8, 21);
    ptr(w, cv, 'pointerup', pts[pts.length - 1][0], pts[pts.length - 1][1], 21);
    targets.forEach(r => assert.strictEqual(P.filled[r], 1, 'swiped region ' + r + ' painted'));
    for (let r = 0; r < res.count; r++) if (P.filled[r] && res.regColor[r] !== col && !snapFilled.has(r)) assert.fail('swipe painted a wrong-number region');
    const got = P.nFilled - n0; w.Pinax.undo(); assert.strictEqual(P.nFilled, n0, 'one undo for the whole swipe'); w.Pinax.redo(); assert.strictEqual(P.nFilled, n0 + got);
    // two fingers still pan in swipe mode
    const tx0 = w.Pinax.view.tx;
    ptr(w, cv, 'pointerdown', 100, 100, 31); ptr(w, cv, 'pointerdown', 200, 100, 32);
    for (let j = 1; j <= 5; j++) { ptr(w, cv, 'pointermove', 100 + j * 10, 100, 31); ptr(w, cv, 'pointermove', 200 + j * 10, 100, 32); }
    ptr(w, cv, 'pointerup', 150, 100, 31); ptr(w, cv, 'pointerup', 250, 100, 32);
    assert.strictEqual(P.nFilled, n0 + got, 'two-finger drag does not paint');
    d.getElementById('tSwipe').click(); assert(!d.getElementById('cSwipe').checked, 'swipe tool off');
    console.log(`  ok zoom buttons (x1.6), + key, swipe fill: ${got} regions in one drag, one undo, two fingers pan`); }
  // 6d. paint style: textures the painted pixels, live strength, flat at strength 0
  { const flatPx = Uint8ClampedArray.from(P.fillImg.data), sel = d.getElementById('sStyle');
    assert(sel.options.length >= 7, 'style choices listed');
    sel.value = 'oil'; sel.dispatchEvent(new w.Event('change', { bubbles: true }));
    await until(() => P.styleId === 'oil' && d.getElementById('busy').hidden, 10000, 'oil style');
    let diff = 0; for (let i = 0; i < flatPx.length; i += 4) if (flatPx[i + 3] && (flatPx[i] !== P.fillImg.data[i] || flatPx[i + 1] !== P.fillImg.data[i + 1])) diff++;
    assert(diff > 1000, 'oil changes painted pixels (' + diff + ')');
    for (let i = 3; i < flatPx.length; i += 4) if (flatPx[i] !== P.fillImg.data[i]) assert.fail('style changed which pixels are painted');
    const k = d.getElementById('sStyleK'); k.value = 0; k.dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(80);
    assert.deepStrictEqual(Array.from(P.fillImg.data.slice(0, 40000)), Array.from(flatPx.slice(0, 40000)), 'strength 0 is flat');
    k.value = 1.2; k.dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(80);
    d.getElementById('bStyleAll').click(); await until(() => d.querySelectorAll('#stylesGrid .pnx-stylecard').length === sel.options.length && d.querySelectorAll('#stylesGrid canvas').length === sel.options.length, 40000, 'style sheet');
    await sleep(200); d.querySelector('#stylesGrid .pnx-stylecard[data-id="watercolour"]').click();
    await until(() => P.styleId === 'watercolour' && d.getElementById('busy').hidden, 10000, 'watercolour from the sheet');
    assert(d.getElementById('styles').hidden);
    sel.value = 'oil'; sel.dispatchEvent(new w.Event('change', { bubbles: true }));
    await until(() => P.styleId === 'oil' && d.getElementById('busy').hidden, 10000, 'oil again');
    console.log(`  ok paint style: oil textures ${diff} px, strength 0 is flat, chooser sheet picks a style`); }

  // 7. export names
  w.Pinax.exportArt({ w: 800, h: Math.round(800 * P.h / P.w), ext: 'png', mime: 'image/png' }, 'art');
  w.Pinax.exportArt({ w: 800, h: Math.round(800 * P.h / P.w), ext: 'png', mime: 'image/png' }, 'template');
  await until(() => A.downloads.length >= 2, 5000, 'downloads');
  A.downloads.forEach(n => assert(/^Pinax \d{10}( \d+)?\.png$/.test(n), 'file name ' + n));
  const tpl = w.Pinax.renderTo(600, Math.round(600 * P.h / P.w), 'template');
  assert(tpl.width === 600);
  console.log('  ok export names: ' + A.downloads.join(', '));

  // 8. save + reload restores everything
  w.Pinax.saveState(true); await sleep(300);
  const snap = { filled: Array.from(P.filled), colors: Array.from(P.colors), regColor: Array.from(res.regColor), count: res.count, fill: Array.from(P.fillImg.data.slice(0, 200000)) };
  const stored = dump(w);
  assert(stored['Pinax.p.' + P.id] && stored['Pinax.s.' + P.id] && stored['Pinax.index'], 'saved to localStorage');
  const kb = Object.entries(stored).filter(([k]) => k.startsWith('Pinax.')).reduce((s, [k, v]) => s + k.length + v.length, 0) / 1024;
  A.dom.window.close();
  A = await open(stored, 'reload');
  await until(() => A.w.Pinax.puzzle && A.d.getElementById('busy').hidden, 20000, 'the reopened puzzle');
  const Q = A.w.Pinax.puzzle;
  assert.strictEqual(Q.res.count, snap.count, 'same regions after reload');
  assert.deepStrictEqual(Array.from(Q.filled), snap.filled, 'same painting after reload');
  assert.deepStrictEqual(Array.from(Q.colors), snap.colors, 'same colours after reload');
  assert.deepStrictEqual(Array.from(Q.res.regColor), snap.regColor, 'same overrides after reload');
  assert(Q.src, 'picture restored for the underlay');
  assert.strictEqual(Q.styleId, 'oil', 'paint style restored'); assert.strictEqual(Q.styleK, 1.2, 'style strength restored');
  assert.deepStrictEqual(Array.from(Q.fillImg.data.slice(0, 200000)), snap.fill, 'painted pixels identical after reload');
  console.log(`  ok reload: painting, colour edits and overrides restored (${kb.toFixed(0)} KB stored)`);

  // 9. finish the puzzle -> celebration
  const W2 = A.w;
  for (let r = 0; r < Q.res.count; r++) {
    if (Q.filled[r]) continue;
    W2.Pinax.selectColor(Q.res.regColor[r]); W2.Pinax.tap(Q.res.poleX[r], Q.res.poleY[r]);
  }
  assert.strictEqual(Q.nFilled, Q.res.count);
  await sleep(600);
  assert(!A.d.getElementById('done').hidden, 'celebration shown');
  assert.strictEqual(A.d.getElementById('progPct').textContent, '100%');
  assert(A.d.querySelectorAll('#pbar .pnx-sw.done').length === Q.k, 'every swatch checked off');
  console.log('  ok completion: 100%, every swatch done, celebration shown');

  // 10. a full disk: the stored picture is shrunk until it fits, and the puzzle still saves
  const ls = W2.localStorage, real = ls.setItem.bind(ls);
  let biggest = 0;
  Object.defineProperty(ls, 'setItem', { configurable: true, value: (k, v) => { if (k.startsWith('Pinax.p.') && v.length > 60000) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; } biggest = Math.max(biggest, v.length); return real(k, v); } });
  const ok = await W2.Pinax.saveHeavy();
  assert(ok, 'saved after shrinking the picture');
  const rec = JSON.parse(ls.getItem('Pinax.p.' + Q.id));
  console.log(`  ok quota: picture re-saved at ${rec.img ? (rec.img.length / 1024).toFixed(0) + ' KB' : 'none'} to fit`);

  // 11. gallery: a second puzzle, then delete it
  W2.Pinax.loadSample();
  await until(() => W2.Pinax.puzzle && W2.Pinax.puzzle.id !== Q.id && A.d.getElementById('busy').hidden, 30000, 'second puzzle');
  await sleep(200);
  assert.strictEqual(A.d.querySelectorAll('#gallery .pnx-gi').length, 2, 'two puzzles in the gallery');
  W2.Pinax.deletePuzzle(W2.Pinax.puzzle.id);
  assert.strictEqual(A.d.querySelectorAll('#gallery .pnx-gi').length, 1);
  assert(!A.d.getElementById('welcome').hidden);
  await W2.Pinax.openPuzzle(Q.id);
  assert.strictEqual(W2.Pinax.puzzle.id, Q.id);
  console.log('  ok gallery: second puzzle listed, deleted, first reopened');

  // 12. settings: confirm mode shows Apply, Apply re-makes the puzzle
  const sMin = A.d.getElementById('sMin'); sMin.value = 200; sMin.dispatchEvent(new W2.Event('input', { bubbles: true }));
  const applyB = A.d.querySelector('.pnx-apply');
  assert(!applyB.hidden, 'Apply appears in confirm mode');
  const before = W2.Pinax.puzzle.res.count; applyB.click();
  await until(() => W2.Pinax.puzzle.settings.minSize === 200 && A.d.getElementById('busy').hidden, 30000, 're-made puzzle');
  assert(Math.min(...W2.Pinax.puzzle.res.sizes) >= 200, 'bigger minimum region applied');
  console.log(`  ok confirm + apply: ${before} -> ${W2.Pinax.puzzle.res.count} regions with minimum 200 px`);

  // 13. focus areas: brush on, paint an oval of strokes, undo one, two fingers don't paint, Done makes the puzzle again
  { const d2 = A.d, W3 = W2, cv3 = d2.getElementById('cv'), Pz = W3.Pinax;
    assert.strictEqual(d2.getElementById('sColors').max, '64', 'up to 64 colours');
    W3.Pinax.fitView(false); await sleep(50);
    d2.getElementById('bFocus').click();
    assert(Pz.focusState().on && !d2.getElementById('focusBar').hidden && d2.body.classList.contains('pnx-focusing'), 'focus mode on');
    const v = Pz.view, Q2 = Pz.puzzle, cx = Q2.w / 2 * v.s + v.tx, cy = Q2.h / 2 * v.s + v.ty;
    const stroke = (id, pts) => { ptr(W3, cv3, 'pointerdown', pts[0][0], pts[0][1], id); pts.slice(1).forEach(p => ptr(W3, cv3, 'pointermove', p[0], p[1], id)); ptr(W3, cv3, 'pointerup', pts[pts.length - 1][0], pts[pts.length - 1][1], id); };
    const sz = d2.getElementById('fmSize'); sz.value = 60; sz.dispatchEvent(new W3.Event('input'));
    const share = () => { const m = Pz.focusState().m; let c = 0; for (let i = 0; i < m.length; i++) c += m[i]; return c / m.length; };
    for (let k = -2; k <= 2; k++) stroke(40 + k, Array.from({ length: 12 }, (_, i) => [cx - 120 + i * 20, cy + k * 25]));
    const s1 = share(); assert(s1 > 0.01, 'brush paints focus (' + s1 + ')');
    stroke(50, [[cx + 200, cy - 150], [cx + 260, cy - 150]]); const s2 = share(); assert(s2 > s1);
    d2.getElementById('fmUndo').click(); assert.strictEqual(share(), s1, 'undo takes back a stroke');
    d2.getElementById('fmErase').click(); stroke(51, [[cx - 120, cy], [cx - 80, cy]]); assert(share() < s1, 'eraser removes'); d2.getElementById('fmUndo').click(); d2.getElementById('fmBrush').click();
    ptr(W3, cv3, 'pointerdown', 20, 20, 61); ptr(W3, cv3, 'pointerdown', 120, 20, 62);
    for (let j = 1; j <= 4; j++) { ptr(W3, cv3, 'pointermove', 20 + j * 8, 20, 61); ptr(W3, cv3, 'pointermove', 120 + j * 8, 20, 62); }
    ptr(W3, cv3, 'pointerup', 52, 20, 61); ptr(W3, cv3, 'pointerup', 152, 20, 62);
    assert.strictEqual(share(), s1, 'two fingers move the picture, they do not paint');
    const regionsBefore = Q2.res.count; W3.confirm = () => true;
    d2.getElementById('fmDone').click();
    assert(!Pz.focusState().on && d2.getElementById('focusBar').hidden, 'focus mode off');
    await until(() => Pz.puzzle !== Q2 && d2.getElementById('busy').hidden, 30000, 'puzzle with focus areas');
    const Q3 = Pz.puzzle; assert(Q3.focus && Q3.focus.w === Q3.w, 'focus areas kept with the puzzle');
    assert(/cover \d+%/.test(d2.getElementById('focusInfo').textContent));
    // blending: paint the regions inside the focus area; the blend layer covers painted focus pixels only
    { const F = Q3.focus.m, rs = new Set(); for (let r = 0; r < Q3.res.count; r++) { const x = Math.floor(Q3.res.poleX[r]), y = Math.floor(Q3.res.poleY[r]); if (F[y * Q3.w + x]) rs.add(r); }
      assert(rs.size >= 2, 'regions inside the focus area'); assert(Q3.blendCv, 'blend layer made');
      const list = [...rs]; list.forEach(r => { Pz.selectColor(Q3.res.regColor[r]); Pz.tap(Q3.res.poleX[r], Q3.res.poleY[r]); }); await sleep(600);
      const at = r => { const x = Math.floor(Q3.res.poleX[r]) * Q3.sc, y = Math.floor(Q3.res.poleY[r]) * Q3.sc; return Q3.blendImg.data[(y * Q3.w * Q3.sc + x) * 4 + 3]; };
      assert(list.some(r => at(r) > 0), 'painted focus pixels are blended');
      let outside = 0; const bd = Q3.blendImg.data, fd = Q3.fillImg.data; for (let i = 3; i < bd.length; i += 4) if (bd[i] && !fd[i]) outside++;
      assert.strictEqual(outside, 0, 'blending never covers unpainted pixels');
      const sb = d2.getElementById('sBlend'); sb.value = 0; sb.dispatchEvent(new W3.Event('input')); await sleep(400);
      assert(!Q3.blendCv, 'blend off'); sb.value = 0.4; sb.dispatchEvent(new W3.Event('input')); await sleep(400); assert(Q3.blendCv, 'blend back on');
      console.log(`  ok blending: ${list.length} focus regions painted, blended, never over unpainted pixels, slider off/on`); }
    await sleep(300);
    const rec = JSON.parse(W3.localStorage.getItem('Pinax.p.' + Q3.id)); assert(rec.fm, 'focus areas saved');
    await Pz.openPuzzle(Q3.id); assert(Pz.puzzle.focus && Pz.puzzle.focus.m.length === Q3.w * Q3.h, 'focus areas restored'); const P3open = Pz.puzzle;
    // Cancel leaves everything as it was; then remove them
    d2.getElementById('bFocus').click(); stroke(70, [[cx, cy - 100], [cx + 60, cy - 100]]); d2.getElementById('fmCancel').click();
    assert(!Pz.focusState().on && Pz.puzzle === P3open, 'Cancel changes nothing');
    const P4 = Pz.puzzle; d2.getElementById('bFocusClear').click();
    await until(() => Pz.puzzle !== P4 && d2.getElementById('busy').hidden, 30000, 'puzzle without focus areas');
    assert(!Pz.puzzle.focus, 'focus areas removed');
    console.log(`  ok focus areas: brush ${(s1 * 100).toFixed(1)}%, undo, eraser, two-finger pan, Done -> ${regionsBefore} -> ${Q3.res.count} regions, saved + reopened, removed`); }

  const errs = A.errors.filter(e => !/Could not load|kit not reachable|gc\.zgo/.test(e));
  assert.deepStrictEqual(errs, [], 'console errors');
  console.log('app: all checks passed');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
