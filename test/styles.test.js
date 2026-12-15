// Paint style test: node test/styles.test.js  (needs the dev dependency "canvas")
const assert = require('assert');
const PBN = require('../pbn-core.js');
const STY = require('../pbn-styles.js');
const { photo, downscale } = require('./images.js');

(async () => {
const cv = downscale(photo(), 400), img = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
const res = await PBN.run(img, { colors: 12, minSize: 40, smooth: 1, seed: 7 });
const sc = 2, W = res.w * sc, H = res.h * sc, L = PBN.scale2x(res.labels, res.w, res.h);
assert.strictEqual(L.length, W * H);

assert(STY.list.length >= 7 && STY.list[0].id === 'flat', 'style list starts with flat');
assert.strictEqual(STY.make('flat', L, W, H, sc, 1), null, 'flat has no texture');
assert.strictEqual(STY.make('nope', L, W, H, sc, 1), null, 'unknown style is flat');

for (const { id } of STY.list.slice(1)) {
  const t0 = Date.now(), a = STY.make(id, L, W, H, sc, 5), ms = Date.now() - t0, b = STY.make(id, L, W, H, sc, 5);
  assert.strictEqual(a.m.length, W * H, `${id}: shade map size`);
  assert.strictEqual(a.w.length, W * H, `${id}: lighten map size`);
  assert(Buffer.compare(Buffer.from(a.m.buffer), Buffer.from(b.m.buffer)) === 0 && Buffer.compare(Buffer.from(a.w), Buffer.from(b.w)) === 0, `${id}: same seed, same texture`);
  let varied = 0; for (let p = 1; p < W * H; p++) if (a.m[p] !== a.m[0] || a.w[p] !== a.w[0]) { varied++; if (varied > 1000) break; }
  assert(varied > 1000, `${id}: texture varies`);
  // shading keeps colours in range and strength 0 is flat
  const out = [0, 0, 0];
  for (const c of [[0, 0, 0], [255, 255, 255], [200, 40, 90]]) for (let p = 0; p < W * H; p += 997) {
    STY.shade(c, a.m[p], a.w[p], 2, a.lumPaper, out); assert(out.every(v => v >= 0 && v <= 255), `${id}: colour out of range`);
    STY.shade(c, a.m[p], a.w[p], 0, a.lumPaper, out); assert.deepStrictEqual(out, c, `${id}: strength 0 is flat`);
  }
  console.log(`ok ${id}: ${W}x${H} in ${ms} ms`);
}
console.log('styles: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
