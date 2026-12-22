// Pipeline test: node test/core.test.js  (needs the dev dependency "canvas")
const assert = require('assert');
const PBN = require('../pbn-core.js');
const { photo, flat, lowContrast, downscale } = require('./images.js');

function check(name, res, minSize) {
  const { w, h, labels, count } = res, n = w * h;
  // every region is one connected piece: flood each region from its first pixel inside its own label
  const seen = new Uint8Array(n), stack = new Int32Array(n);
  for (let r = 0; r < count; r++) {
    const p0 = res.pixels[res.offsets[r]]; let sp = 0, got = 0; stack[sp++] = p0; seen[p0] = 1;
    while (sp) { const q = stack[--sp], x = q % w; got++;
      for (const nb of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) if (nb >= 0 && nb < n && !seen[nb] && labels[nb] === r) { seen[nb] = 1; stack[sp++] = nb; } }
    assert.strictEqual(got, res.sizes[r], `${name}: region ${r} is split (${got} of ${res.sizes[r]} px reachable)`);
  }
  // sizes, colours, label points
  let tiny = 0;
  for (let r = 0; r < count; r++) {
    if (res.sizes[r] < minSize) tiny++;
    const x = Math.floor(res.poleX[r]), y = Math.floor(res.poleY[r]);
    assert.strictEqual(labels[y * w + x], r, `${name}: label of region ${r} is outside it`);
    assert(res.font[r] > 0 && res.poleR[r] >= 0.5, `${name}: region ${r} has no label size`);
    assert(res.regColor[r] >= 0 && res.regColor[r] < res.k, `${name}: region ${r} has no palette number`);
  }
  assert.strictEqual(tiny, count > 1 ? 0 : tiny, `${name}: ${tiny} regions are smaller than ${minSize} px`);
  // neighbours never share a number (they would have been one region)
  for (let p = 0; p < n; p++) { const x = p % w;
    if (x < w - 1 && labels[p + 1] !== labels[p]) assert.notStrictEqual(res.idx[p + 1], res.idx[p], `${name}: touching regions share a colour`);
    if (p + w < n && labels[p + w] !== labels[p]) assert.notStrictEqual(res.idx[p + w], res.idx[p], `${name}: touching regions share a colour`); }
  // every palette number is used
  const used = new Set(res.regColor); assert.strictEqual(used.size, res.k, `${name}: unused palette colours`);
  // the stored map rebuilds the same regions
  const back = PBN.build(PBN.decodeIdx(PBN.encodeIdx(res.idx), n), w, h);
  assert.strictEqual(back.count, count); assert.deepStrictEqual(Array.from(back.labels.slice(0, 5000)), Array.from(labels.slice(0, 5000)));
  const fontsShown = Array.from(res.font).filter(f => f >= 7).length;
  console.log(`  ok ${name}: ${w}x${h}, ${res.k} colours, ${count} regions, merge passes ${res.passes}, labels legible at 1x: ${fontsShown}/${count}, smallest region ${Math.min(...res.sizes)} px, map ${PBN.encodeIdx(res.idx).length} bytes`);
}

(async () => {
  const cases = [
    ['high-res photo', downscale(photo(), 900), { smooth: 1, colors: 16, minSize: 60 }],
    ['photo, 40 colours, no smoothing', downscale(photo(), 900), { smooth: 0, colors: 40, minSize: 30 }],
    ['photo, 64 colours', downscale(photo(), 900), { smooth: 1, colors: 64, minSize: 30 }],
    ['flat illustration', downscale(flat(), 900), { smooth: 1, colors: 12, minSize: 60 }],
    ['low-contrast', downscale(lowContrast(), 900), { smooth: 2, colors: 16, minSize: 60 }],
    ['preset palette', downscale(flat(), 600), { smooth: 1, colors: 8, minSize: 60, mode: 'preset', preset: ['#000000', '#ffffff', '#ff0000', '#00aa00', '#0000ff', '#ffff00', '#8b4513', '#87ceeb', '#ff69b4', '#808080'] }],
  ];
  for (const [name, cv, opts] of cases) {
    const img = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
    const t = Date.now(), stages = [];
    const res = await PBN.run(img, Object.assign({ seed: 1 }, opts), s => stages.push(s));
    check(name, res, opts.minSize);
    console.log(`     ${Date.now() - t} ms; stages: ${stages.join(' > ')}`);
    if (name === 'flat illustration') {   // locked palette re-run keeps every colour in place
      const again = await PBN.run(img, { smooth: 1, minSize: 120, mode: 'locked', lockedLab: res.lab });
      assert.strictEqual(again.k, res.k); check('locked palette re-run', again, 120);
    }
  }
  // focus areas: an oval in the middle of the photo gets its own colours, used only there, and calmer regions
  { const cv = downscale(photo(), 900), w = cv.width, h = cv.height, img = cv.getContext('2d').getImageData(0, 0, w, h), focus = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (((x - w / 2) / (w * 0.22)) ** 2 + ((y - h / 2) / (h * 0.3)) ** 2 < 1) focus[y * w + x] = 1;
    const base = await PBN.run(img, { seed: 1, smooth: 2, colors: 16, minSize: 60 }), stages = [];
    const t = Date.now(), res = await PBN.run(img, { seed: 1, smooth: 2, colors: 16, minSize: 60, focus, focusColors: 6 }, s => stages.push(s));
    check('photo with a focus area', res, 60);
    assert(res.k <= 16, 'focus areas keep the colour count');
    assert(stages.includes('Smoothing the focus areas'));
    const inUse = new Set(), outUse = new Set();
    for (let p = 0; p < w * h; p++) (focus[p] ? inUse : outUse).add(res.idx[p]);
    const only = [...inUse].filter(c => !outUse.has(c));
    assert(only.length >= 2, 'the focus area has colours of its own (' + only.length + ')');
    const regionsIn = r => { const s = new Set(); for (let p = 0; p < w * h; p++) if (focus[p]) s.add(r.labels[p]); return s.size; };
    const nIn = regionsIn(res), nBase = regionsIn(base);
    assert(nIn < nBase, `focus area is calmer: ${nIn} regions vs ${nBase}`);
    console.log(`     ${Date.now() - t} ms; focus area: ${only.length} colours of its own, ${nIn} regions inside vs ${nBase} without focus`);
    const locked = await PBN.run(img, { seed: 1, smooth: 2, minSize: 60, mode: 'locked', lockedLab: res.lab, focus });
    assert.strictEqual(locked.k, res.k); check('locked re-run with a focus area', locked, 60);
    const tiny = new Uint8Array(w * h); tiny[5] = 1;
    const same = await PBN.run(img, { seed: 1, smooth: 2, colors: 16, minSize: 60, focus: tiny });
    assert.deepStrictEqual(same.hex, base.hex, 'a focus area of a few pixels is ignored'); }
  // determinism: same input, same regions (saved progress depends on the stored map, but this keeps re-generation stable)
  const cv = downscale(flat(), 400), img = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
  const a = await PBN.run(img, { seed: 5 }), b = await PBN.run(img, { seed: 5 });
  assert.strictEqual(a.count, b.count); assert.deepStrictEqual(a.hex, b.hex);
  // scale2x + edge mask
  const L2 = PBN.scale2x(a.labels, a.w, a.h), m = PBN.edgeMask(L2, a.w * 2, a.h * 2);
  assert.strictEqual(L2.length, a.w * a.h * 4); assert(m.some(v => v) && !m.every(v => v));
  // colour round trip
  for (const hx of ['#000000', '#ffffff', '#12ab9f', '#ff8800']) { const l = PBN.hex2lab(hx); assert.strictEqual(PBN.lab2hex(l[0], l[1], l[2]), hx); }
  console.log('core: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
