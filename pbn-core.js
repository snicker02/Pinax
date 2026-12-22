/*!
 * pbn-core.js — the paint-by-numbers pipeline of Pinax (no DOM; runs in browsers and Node)
 * MIT License — Copyright (c) 2026 Brad Stefanov (snicker02)
 * Created with help from Claude AI
 *
 *   PBN.run(imageData, opts, onStage) -> Promise<result>     the whole pipeline
 *   PBN.build(idx, w, h)                                     regions + label points from a palette-index map
 *   opts: { smooth 0..3, colors 4..64, minSize, thin, seed, mode: 'image' | 'locked' | 'preset',
 *           lockedLab: Float32Array(k*3), preset: ['#rrggbb', ...],
 *           focus: Uint8Array(w*h) 1 = focus area (faces...), focusColors: palette colours kept for it }
 *   In a focus area the picture is smoothed harder, it gets its own colours picked from its own pixels,
 *   and pixels match colours by lightness first, so shading reads as gentle steps, not hue blotches.
 *   result: { w, h, idx, k, lab (k*3 base Lab), hex[k], labels, count, regColor, sizes, offsets, pixels,
 *             bbox, poleX, poleY, poleR, font }
 */
(function (root) {
  'use strict';

  /* ---------------- colour ---------------- */
  var LIN = new Float32Array(256);
  for (var i = 0; i < 256; i++) { var c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function fLab(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
  function rgb2lab(r, g, b, out, o) {
    var R = LIN[r], G = LIN[g], B = LIN[b];
    var x = fLab((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
    var y = fLab(R * 0.2126 + G * 0.7152 + B * 0.0722);
    var z = fLab((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
    out[o] = 116 * y - 16; out[o + 1] = 500 * (x - y); out[o + 2] = 200 * (y - z);
  }
  function lab2rgb(L, a, b) {
    var fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
    function inv(t) { var t3 = t * t * t; return t3 > 0.008856 ? t3 : (t - 16 / 116) / 7.787; }
    var x = inv(fx) * 0.95047, y = inv(fy), z = inv(fz) * 1.08883;
    var lin = [x * 3.2406 - y * 1.5372 - z * 0.4986, -x * 0.9689 + y * 1.8758 + z * 0.0415, x * 0.0557 - y * 0.2040 + z * 1.0570];
    return lin.map(function (v) {
      v = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055;
      return Math.max(0, Math.min(255, Math.round(v * 255)));
    });
  }
  function hex2rgb(h) { h = String(h).replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0]; }
  function rgb2hex(c) { return '#' + c.map(function (v) { return (v | 0).toString(16).padStart(2, '0'); }).join(''); }
  function hex2lab(h) { var c = hex2rgb(h), o = [0, 0, 0]; rgb2lab(c[0], c[1], c[2], o, 0); return o; }
  function lab2hex(L, a, b) { return rgb2hex(lab2rgb(L, a, b)); }

  function mulberry32(a) {
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  /* ---------------- 2. edge-preserving smoothing (bilateral, radius 2) ---------------- */
  function bilateral(data, w, h, passes) {
    var R = 2, side = 2 * R + 1, sigS = 1.6, sigR = 24;
    var ws = new Float32Array(side * side);
    for (var dy = -R; dy <= R; dy++) for (var dx = -R; dx <= R; dx++) ws[(dy + R) * side + dx + R] = Math.exp(-(dx * dx + dy * dy) / (2 * sigS * sigS));
    var lut = new Float32Array((3 * 255 * 255 >> 2) + 1);
    for (var q = 0; q < lut.length; q++) lut[q] = Math.exp(-(q * 4) / (2 * sigR * sigR));
    var src = new Uint8ClampedArray(data), dst = new Uint8ClampedArray(data.length);
    for (var pass = 0; pass < passes; pass++) {
      for (var y = 0; y < h; y++) {
        var y0 = Math.max(0, y - R), y1 = Math.min(h - 1, y + R);
        for (var x = 0; x < w; x++) {
          var o = (y * w + x) * 4, r0 = src[o], g0 = src[o + 1], b0 = src[o + 2];
          var x0 = Math.max(0, x - R), x1 = Math.min(w - 1, x + R), sr = 0, sg = 0, sb = 0, sw = 0;
          for (var yy = y0; yy <= y1; yy++) {
            var wrow = (yy - y + R) * side + R - x, base = yy * w;
            for (var xx = x0; xx <= x1; xx++) {
              var p = (base + xx) * 4, dr = src[p] - r0, dg = src[p + 1] - g0, db = src[p + 2] - b0;
              var wt = ws[wrow + xx] * lut[(dr * dr + dg * dg + db * db) >> 2];
              sr += src[p] * wt; sg += src[p + 1] * wt; sb += src[p + 2] * wt; sw += wt;
            }
          }
          dst[o] = sr / sw; dst[o + 1] = sg / sw; dst[o + 2] = sb / sw; dst[o + 3] = 255;
        }
      }
      var t = src; src = dst; dst = t;
    }
    return src;
  }

  function toLab(data, n) {
    var lab = new Float32Array(n * 3), cache = new Map();
    for (var p = 0; p < n; p++) {
      var o = p * 4, key = (data[o] << 16) | (data[o + 1] << 8) | data[o + 2], hit = cache.get(key);
      if (hit === undefined) { rgb2lab(data[o], data[o + 1], data[o + 2], lab, p * 3); if (cache.size < 300000) cache.set(key, p * 3); }
      else { lab[p * 3] = lab[hit]; lab[p * 3 + 1] = lab[hit + 1]; lab[p * 3 + 2] = lab[hit + 2]; }
    }
    return lab;
  }

  /* ---------------- 3. palette: k-means in Lab ---------------- */
  function d2(a, i, b, j) { var x = a[i] - b[j], y = a[i + 1] - b[j + 1], z = a[i + 2] - b[j + 2]; return x * x + y * y + z * z; }
  function kmeans(lab, n, k, seed) {
    var rnd = mulberry32(seed >>> 0 || 1), S = Math.min(n, 40000), s = new Float32Array(S * 3);
    for (var i = 0; i < S; i++) { var p = Math.min(n - 1, Math.floor((i + rnd()) * n / S)); s[i * 3] = lab[p * 3]; s[i * 3 + 1] = lab[p * 3 + 1]; s[i * 3 + 2] = lab[p * 3 + 2]; }
    var C = new Float32Array(k * 3), D = new Float64Array(S), first = Math.floor(rnd() * S);
    C[0] = s[first * 3]; C[1] = s[first * 3 + 1]; C[2] = s[first * 3 + 2];
    for (i = 0; i < S; i++) D[i] = d2(s, i * 3, C, 0);
    var got = 1;
    for (var c = 1; c < k; c++) {   // k-means++
      var sum = 0; for (i = 0; i < S; i++) sum += D[i];
      if (sum <= 1e-9) break;
      var r = rnd() * sum, pick = S - 1;
      for (i = 0; i < S; i++) { r -= D[i]; if (r <= 0) { pick = i; break; } }
      C[c * 3] = s[pick * 3]; C[c * 3 + 1] = s[pick * 3 + 1]; C[c * 3 + 2] = s[pick * 3 + 2]; got++;
      for (i = 0; i < S; i++) { var dd = d2(s, i * 3, C, c * 3); if (dd < D[i]) D[i] = dd; }
    }
    k = got; C = C.slice(0, k * 3);
    var asg = new Int32Array(S), sums = new Float64Array(k * 3), cnt = new Int32Array(k);
    for (var it = 0; it < 24; it++) {
      sums.fill(0); cnt.fill(0);
      for (i = 0; i < S; i++) {
        var best = 0, bd = Infinity;
        for (c = 0; c < k; c++) { var e = d2(s, i * 3, C, c * 3); if (e < bd) { bd = e; best = c; } }
        asg[i] = best; D[i] = bd; cnt[best]++; sums[best * 3] += s[i * 3]; sums[best * 3 + 1] += s[i * 3 + 1]; sums[best * 3 + 2] += s[i * 3 + 2];
      }
      var shift = 0;
      for (c = 0; c < k; c++) {
        var nx, ny, nz;
        if (cnt[c]) { nx = sums[c * 3] / cnt[c]; ny = sums[c * 3 + 1] / cnt[c]; nz = sums[c * 3 + 2] / cnt[c]; }
        else {   // empty cluster: restart it on the worst-fitting sample
          var far = 0; for (i = 1; i < S; i++) if (D[i] > D[far]) far = i;
          nx = s[far * 3]; ny = s[far * 3 + 1]; nz = s[far * 3 + 2]; D[far] = 0;
        }
        shift = Math.max(shift, Math.abs(nx - C[c * 3]) + Math.abs(ny - C[c * 3 + 1]) + Math.abs(nz - C[c * 3 + 2]));
        C[c * 3] = nx; C[c * 3 + 1] = ny; C[c * 3 + 2] = nz;
      }
      if (shift < 0.25) break;
    }
    return dedupe(C, 1.5);
  }
  function dedupe(C, tol) {
    var out = [];
    for (var c = 0; c < C.length / 3; c++) {
      var dup = false;
      for (var j = 0; j < out.length; j += 3) if (d2(C, c * 3, out, j) < tol * tol) { dup = true; break; }
      if (!dup) out.push(C[c * 3], C[c * 3 + 1], C[c * 3 + 2]);
    }
    return new Float32Array(out);
  }
  function nearest(lab, n, C) {
    var k = C.length / 3, idx = new Uint8Array(n);
    for (var p = 0; p < n; p++) {
      var best = 0, bd = Infinity, o = p * 3;
      for (var c = 0; c < k; c++) { var e = d2(lab, o, C, c * 3); if (e < bd) { bd = e; best = c; } }
      idx[p] = best;
    }
    return idx;
  }
  // removes salt-and-pepper specks: a pixel that only 1-2 of its 3x3 block agree with takes the block's majority
  function modeFilter(idx, w, h, k) {
    var out = new Uint8Array(idx), cnt = new Uint8Array(k), nb = new Int32Array(9);
    for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) {
      var p = y * w + x, m = 0;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var v = idx[p + dy * w + dx]; nb[m++] = v; cnt[v]++; }
      if (cnt[idx[p]] <= 2) {
        var best = idx[p], bc = cnt[best];
        for (var j = 0; j < 9; j++) if (cnt[nb[j]] > bc) { bc = cnt[nb[j]]; best = nb[j]; }
        if (bc >= 4) out[p] = best;
      }
      for (j = 0; j < 9; j++) cnt[nb[j]] = 0;
    }
    return out;
  }

  /* ---------------- 4. regions ---------------- */
  function components(idx, w, h) {
    var n = w * h, labels = new Int32Array(n).fill(-1), stack = new Int32Array(n), sizes = [], colors = [], count = 0;
    for (var p0 = 0; p0 < n; p0++) {
      if (labels[p0] >= 0) continue;
      var col = idx[p0], sp = 0, size = 0;
      labels[p0] = count; stack[sp++] = p0;
      while (sp) {
        var q = stack[--sp], x = q % w; size++;
        if (x > 0 && labels[q - 1] < 0 && idx[q - 1] === col) { labels[q - 1] = count; stack[sp++] = q - 1; }
        if (x < w - 1 && labels[q + 1] < 0 && idx[q + 1] === col) { labels[q + 1] = count; stack[sp++] = q + 1; }
        if (q >= w && labels[q - w] < 0 && idx[q - w] === col) { labels[q - w] = count; stack[sp++] = q - w; }
        if (q < n - w && labels[q + w] < 0 && idx[q + w] === col) { labels[q + w] = count; stack[sp++] = q + w; }
      }
      sizes.push(size); colors.push(col); count++;
    }
    return { labels: labels, count: count, sizes: Int32Array.from(sizes), colors: Int32Array.from(colors) };
  }

  // Merge every region under minSize (and, with thin, every sliver too narrow to hold anything) into the
  // touching region with the closest colour, then relabel, until nothing is left to merge. A small region
  // is connected and touches its target, so the union is connected; the final labels come from a fresh
  // connected-components pass, so no region can ever be split in two.
  function cleanup(idx, w, h, C, minSize, thin) {
    var k = C.length / 3, cd = new Float32Array(k * k);
    for (var a = 0; a < k; a++) for (var b = 0; b < k; b++) cd[a * k + b] = Math.sqrt(d2(C, a * 3, C, b * 3));
    var cc, n = w * h, passes = 0;
    for (; passes < 60; passes++) {
      cc = components(idx, w, h);
      var R = cc.count, labels = cc.labels, sizes = cc.sizes, cols = cc.colors;
      if (R <= 1) break;
      var small = new Uint8Array(R), any = false;
      for (var r = 0; r < R; r++) if (sizes[r] < minSize) { small[r] = 1; any = true; }
      if (thin) {   // a region with no pixel whose whole 3x3 block is its own is at most 2 px wide everywhere
        var core = new Uint8Array(R);
        for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) {
          var p = y * w + x, l = labels[p];
          if (core[l] || small[l]) continue;
          if (labels[p - 1] === l && labels[p + 1] === l && labels[p - w] === l && labels[p + w] === l &&
              labels[p - w - 1] === l && labels[p - w + 1] === l && labels[p + w - 1] === l && labels[p + w + 1] === l) core[l] = 1;
        }
        for (r = 0; r < R; r++) if (!core[r] && !small[r]) { small[r] = 1; any = true; }
      }
      if (!any) break;
      // best neighbour per merging region: closest colour, then the biggest neighbour
      var best = new Int32Array(R).fill(-1), bestD = new Float32Array(R).fill(Infinity);
      var consider = function (s, t) {
        var dd = cd[cols[s] * k + cols[t]];
        if (dd < bestD[s] || (dd === bestD[s] && sizes[t] > sizes[best[s]])) { bestD[s] = dd; best[s] = t; }
      };
      for (y = 0; y < h; y++) {
        var row = y * w;
        for (x = 0; x < w; x++) {
          var q = row + x, la = labels[q], lb;
          if (x < w - 1 && (lb = labels[q + 1]) !== la) { if (small[la]) consider(la, lb); if (small[lb]) consider(lb, la); }
          if (y < h - 1 && (lb = labels[q + w]) !== la) { if (small[la]) consider(la, lb); if (small[lb]) consider(lb, la); }
        }
      }
      var parent = new Int32Array(R);
      for (r = 0; r < R; r++) parent[r] = r;
      var find = function (v) { while (parent[v] !== v) { parent[v] = parent[parent[v]]; v = parent[v]; } return v; };
      var order = [];
      for (r = 0; r < R; r++) if (small[r] && best[r] >= 0) order.push(r);
      order.sort(function (u, v) { return sizes[u] - sizes[v]; });
      var merged = 0;
      for (var i = 0; i < order.length; i++) {
        var s = order[i], t = find(best[s]);
        if (find(s) !== s || t === s) continue;   // already absorbed, or its target was merged into it
        parent[s] = t; merged++;
      }
      if (!merged) break;
      var colOf = new Int32Array(R);
      for (r = 0; r < R; r++) colOf[r] = cols[find(r)];
      for (q = 0; q < n; q++) idx[q] = colOf[labels[q]];
    }
    return { cc: components(idx, w, h), passes: passes };
  }

  /* ---------------- 5. label points: pole of inaccessibility via an exact distance transform ---------------- */
  function edt1d(f, n, d, v, z) {
    var k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (var q = 1; q < n; q++) {
      var s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (q = 0; q < n; q++) { while (z[k + 1] < q) k++; var dq = q - v[k]; d[q] = dq * dq + f[v[k]]; }
  }
  // squared distance from every pixel to the nearest edge pixel (a pixel that touches another region or the frame)
  // (noFrame: the picture's own border doesn't count as an edge; used by the paint styles)
  function distanceToEdges(labels, w, h, noFrame) {
    var n = w * h, INF = 1e20, g = new Float64Array(n);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var p = y * w + x, l = labels[p];
      var edge = noFrame
        ? (x > 0 && labels[p - 1] !== l) || (x < w - 1 && labels[p + 1] !== l) || (y > 0 && labels[p - w] !== l) || (y < h - 1 && labels[p + w] !== l)
        : x === 0 || y === 0 || x === w - 1 || y === h - 1 || labels[p - 1] !== l || labels[p + 1] !== l || labels[p - w] !== l || labels[p + w] !== l;
      g[p] = edge ? 0 : INF;
    }
    var m = Math.max(w, h), f = new Float64Array(m), d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
    for (x = 0; x < w; x++) { for (y = 0; y < h; y++) f[y] = g[y * w + x]; edt1d(f, h, d, v, z); for (y = 0; y < h; y++) g[y * w + x] = d[y]; }
    for (y = 0; y < h; y++) { for (x = 0; x < w; x++) f[x] = g[y * w + x]; edt1d(f, w, d, v, z); for (x = 0; x < w; x++) g[y * w + x] = d[x]; }
    return g;
  }
  // biggest font (in image px) whose number fits inside a circle of radius r
  function labelFont(r, digits) {
    var tw = 0.58 * digits, th = 0.74;
    return 1.9 * r / Math.sqrt(tw * tw + th * th);
  }

  function build(idx, w, h, cc) {
    cc = cc || components(idx, w, h);
    var n = w * h, R = cc.count, labels = cc.labels;
    var offsets = new Int32Array(R + 1), pixels = new Int32Array(n), bbox = new Int32Array(R * 4), sx = new Float64Array(R), sy = new Float64Array(R);
    for (var r = 0; r < R; r++) { bbox[r * 4] = w; bbox[r * 4 + 1] = h; bbox[r * 4 + 2] = -1; bbox[r * 4 + 3] = -1; }
    for (var p = 0; p < n; p++) offsets[labels[p] + 1]++;
    for (r = 0; r < R; r++) offsets[r + 1] += offsets[r];
    var fillp = offsets.slice(0, R);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      p = y * w + x; var l = labels[p];
      pixels[fillp[l]++] = p; sx[l] += x; sy[l] += y;
      var b = l * 4;
      if (x < bbox[b]) bbox[b] = x; if (y < bbox[b + 1]) bbox[b + 1] = y; if (x > bbox[b + 2]) bbox[b + 2] = x; if (y > bbox[b + 3]) bbox[b + 3] = y;
    }
    var D = distanceToEdges(labels, w, h), maxD = new Float64Array(R);
    for (p = 0; p < n; p++) if (D[p] > maxD[labels[p]]) maxD[labels[p]] = D[p];
    // among the pixels within half a pixel of the deepest one, take the one nearest the centroid (labels sit centred)
    var poleX = new Float32Array(R), poleY = new Float32Array(R), poleR = new Float32Array(R), font = new Float32Array(R), bestC = new Float64Array(R).fill(Infinity);
    for (r = 0; r < R; r++) { var mr = Math.sqrt(maxD[r]); maxD[r] = mr > 0.5 ? (mr - 0.5) * (mr - 0.5) : 0; }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      p = y * w + x; l = labels[p];
      if (D[p] < maxD[l]) continue;
      var sz = offsets[l + 1] - offsets[l], cx = sx[l] / sz - x, cy = sy[l] / sz - y, c2 = cx * cx + cy * cy;
      if (c2 < bestC[l]) { bestC[l] = c2; poleX[l] = x + 0.5; poleY[l] = y + 0.5; poleR[l] = Math.sqrt(D[p]) + 0.5; }
    }
    var sizes = new Int32Array(R);
    for (r = 0; r < R; r++) sizes[r] = offsets[r + 1] - offsets[r];
    return { w: w, h: h, idx: idx, labels: labels, count: R, regColor: Int32Array.from(cc.colors), sizes: sizes, offsets: offsets,
      pixels: pixels, bbox: bbox, poleX: poleX, poleY: poleY, poleR: poleR, font: font };
  }
  // font sizes depend on how many digits each region's number has
  function fonts(res, maxFont) {
    for (var r = 0; r < res.count; r++) {
      var digits = String(res.regColor[r] + 1).length;
      res.font[r] = Math.min(maxFont || 1e9, labelFont(res.poleR[r], digits));
    }
  }

  /* ---------------- palette order + renumbering ---------------- */
  function paletteOrder(C) {
    var k = C.length / 3, items = [];
    for (var c = 0; c < k; c++) {
      var L = C[c * 3], a = C[c * 3 + 1], b = C[c * 3 + 2], ch = Math.sqrt(a * a + b * b), hue = (Math.atan2(b, a) * 180 / Math.PI + 360 - 20) % 360;
      items.push({ c: c, key: ch < 10 ? -1000 + (100 - L) : Math.floor(hue / 30) * 1000 + (100 - L) });
    }
    items.sort(function (u, v) { return u.key - v.key; });
    return items.map(function (o) { return o.c; });
  }
  // drop unused colours (unless keepAll), sort the rest, remap idx in place; returns the new Lab list
  function renumber(idx, C, keepAll) {
    var k = C.length / 3, used = new Uint8Array(k);
    for (var p = 0; p < idx.length; p++) used[idx[p]] = 1;
    var order = keepAll ? Array.from({ length: k }, function (_, i) { return i; }) : paletteOrder(C).filter(function (c) { return used[c]; });
    var map = new Int32Array(k).fill(-1), out = new Float32Array(order.length * 3);
    order.forEach(function (c, i) { map[c] = i; out[i * 3] = C[c * 3]; out[i * 3 + 1] = C[c * 3 + 1]; out[i * 3 + 2] = C[c * 3 + 2]; });
    for (p = 0; p < idx.length; p++) idx[p] = map[idx[p]];
    return out;
  }

  /* ---------------- focus areas ---------------- */
  // a soft-edged copy of the mask (box blur), so the extra smoothing fades in at the edge
  function feather(mask, w, h, R) {
    var n = w * h, ii = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(n);
    for (var y = 0; y < h; y++) { var s = 0; for (var x = 0; x < w; x++) { s += mask[y * w + x] ? 1 : 0; ii[(y + 1) * (w + 1) + x + 1] = ii[y * (w + 1) + x + 1] + s; } }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
      out[y * w + x] = (ii[y1 * (w + 1) + x1] - ii[y0 * (w + 1) + x1] - ii[y1 * (w + 1) + x0] + ii[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    }
    return out;
  }
  // wide, tight-range bilateral inside the focus area: wipes skin texture and specks, keeps shading and features
  function focusSmooth(data, w, h, soft, passes) {
    var R = 5, side = 2 * R + 1, sigS = 3.5, sigR = 11, ws = new Float32Array(side * side);
    for (var dy = -R; dy <= R; dy++) for (var dx = -R; dx <= R; dx++) ws[(dy + R) * side + dx + R] = Math.exp(-(dx * dx + dy * dy) / (2 * sigS * sigS));
    var lut = new Float32Array((3 * 255 * 255 >> 2) + 1);
    for (var q = 0; q < lut.length; q++) lut[q] = Math.exp(-(q * 4) / (6 * sigR * sigR));
    var src = new Uint8ClampedArray(data);
    for (var pass = 0; pass < passes; pass++) {
      var dst = new Uint8ClampedArray(src);
      for (var y = 0; y < h; y++) {
        var y0 = Math.max(0, y - R), y1 = Math.min(h - 1, y + R);
        for (var x = 0; x < w; x++) {
          var a = soft[y * w + x]; if (a <= 0) continue;
          var o = (y * w + x) * 4, r0 = src[o], g0 = src[o + 1], b0 = src[o + 2];
          var x0 = Math.max(0, x - R), x1 = Math.min(w - 1, x + R), sr = 0, sg = 0, sb = 0, sw = 0;
          for (var yy = y0; yy <= y1; yy++) {
            var wrow = (yy - y + R) * side + R - x, base = yy * w;
            for (var xx = x0; xx <= x1; xx++) {
              var p = (base + xx) * 4, dr = src[p] - r0, dg = src[p + 1] - g0, db = src[p + 2] - b0;
              var wt = ws[wrow + xx] * lut[(dr * dr + dg * dg + db * db) >> 2];
              sr += src[p] * wt; sg += src[p + 1] * wt; sb += src[p + 2] * wt; sw += wt;
            }
          }
          dst[o] = r0 + (sr / sw - r0) * a; dst[o + 1] = g0 + (sg / sw - g0) * a; dst[o + 2] = b0 + (sb / sw - b0) * a;
        }
      }
      src = dst;
    }
    return src;
  }
  function pickLab(lab, list) {
    var a = new Float32Array(list.length * 3);
    for (var i = 0; i < list.length; i++) { var p = list[i] * 3; a[i * 3] = lab[p]; a[i * 3 + 1] = lab[p + 1]; a[i * 3 + 2] = lab[p + 2]; }
    return a;
  }
  // nearest colour; outside the focus area only the first kOut colours, inside all of them, lightness first
  function nearestFocus(lab, n, C, focus, kOut, hueW) {
    var k = C.length / 3, idx = new Uint8Array(n);
    for (var p = 0; p < n; p++) {
      var f = focus[p], kk = f ? k : kOut, hw = f ? hueW : 1, o = p * 3, best = 0, bd = Infinity;
      for (var c = 0; c < kk; c++) {
        var dl = lab[o] - C[c * 3], da = lab[o + 1] - C[c * 3 + 1], db = lab[o + 2] - C[c * 3 + 2], e = dl * dl + hw * (da * da + db * db);
        if (e < bd) { bd = e; best = c; }
      }
      idx[p] = best;
    }
    return idx;
  }

  /* ---------------- whole pipeline ---------------- */
  function run(img, opts, onStage) {
    opts = opts || {};
    var w = img.width, h = img.height, n = w * h, data = img.data, st = onStage || function () {}, out = {};
    var mode = opts.mode || 'image', K = Math.max(2, Math.min(64, opts.colors | 0 || 16)), smooth = opts.smooth | 0;
    var lab, C, idx, focus = null, inF = null, kOut = 0;
    if (opts.focus && opts.focus.length === n) {
      inF = []; for (var q = 0; q < n; q++) if (opts.focus[q]) inF.push(q);
      if (inF.length >= 64) focus = opts.focus; else inF = null;
    }
    return Promise.resolve()
      .then(function () { return st('Smoothing'); })
      .then(function () {
        if (smooth > 0) data = bilateral(data, w, h, smooth);
        if (focus) { st('Smoothing the focus areas'); data = focusSmooth(data, w, h, feather(focus, w, h, 3), 2 + (smooth >= 2 ? 1 : 0)); }
        return st('Converting to Lab colour');
      })
      .then(function () { lab = toLab(data, n); return st('Finding the palette'); })
      .then(function () {
        if (mode === 'locked' && opts.lockedLab && opts.lockedLab.length >= 3) C = new Float32Array(opts.lockedLab);
        else if (mode === 'preset' && opts.preset && opts.preset.length) {
          var P = new Float32Array(opts.preset.length * 3);
          opts.preset.forEach(function (hx, i) { var l = hex2lab(hx); P[i * 3] = l[0]; P[i * 3 + 1] = l[1]; P[i * 3 + 2] = l[2]; });
          if (opts.preset.length <= K) C = P;
          else {   // the image's own clusters, each snapped to the nearest colour of the preset
            var cl = kmeans(lab, n, K, opts.seed || 1), pick = [];
            for (var c = 0; c < cl.length / 3; c++) {
              var best = 0, bd = Infinity;
              for (var j = 0; j < opts.preset.length; j++) { var e = d2(cl, c * 3, P, j * 3); if (e < bd) { bd = e; best = j; } }
              if (pick.indexOf(best) < 0) pick.push(best);
            }
            C = new Float32Array(pick.length * 3);
            pick.forEach(function (j, i) { C[i * 3] = P[j * 3]; C[i * 3 + 1] = P[j * 3 + 1]; C[i * 3 + 2] = P[j * 3 + 2]; });
          }
        } else if (focus) {
          // the focus area gets its own colours from its own pixels; the rest of the picture shares the others
          var F = Math.max(2, Math.min(K - 2, opts.focusColors | 0 || 6)), outF = [];
          for (var p = 0, j = 0; p < n; p++) { if (j < inF.length && inF[j] === p) j++; else outF.push(p); }
          if (outF.length < 64) F = K;
          var Cin = kmeans(pickLab(lab, inF), inF.length, F, opts.seed || 1);
          var Cout = F < K ? kmeans(pickLab(lab, outF), outF.length, K - F, opts.seed || 1) : new Float32Array(0);
          // a focus colour almost the same as one of the others is left out: the area can use that one
          var keep = [];
          for (var a = 0; a < Cin.length / 3; a++) {
            var near = false; for (var b = 0; b < Cout.length / 3; b++) if (d2(Cin, a * 3, Cout, b * 3) < 16) { near = true; break; }
            if (!near) keep.push(Cin[a * 3], Cin[a * 3 + 1], Cin[a * 3 + 2]);
          }
          C = new Float32Array(Cout.length + keep.length); C.set(Cout); C.set(keep, Cout.length); kOut = Cout.length ? Cout.length / 3 : C.length / 3;
        } else C = kmeans(lab, n, K, opts.seed || 1);
        if (focus && !kOut) kOut = C.length / 3;   // locked / preset palettes: every colour everywhere, still lightness first inside
        return st('Snapping pixels to the palette');
      })
      .then(function () {
        idx = focus ? nearestFocus(lab, n, C, focus, kOut, 0.35) : nearest(lab, n, C); lab = null;
        var k = C.length / 3;
        if (smooth >= 1) idx = modeFilter(idx, w, h, k);
        if (smooth >= 3) idx = modeFilter(idx, w, h, k);
        return st('Merging small regions');
      })
      .then(function () {
        var cl = cleanup(idx, w, h, C, Math.max(1, opts.minSize == null ? 60 : opts.minSize), opts.thin !== false);
        out.passes = cl.passes;
        return st('Numbering');
      })
      .then(function () {
        C = renumber(idx, C, mode === 'locked');
        return st('Placing numbers');
      })
      .then(function () {
        var res = build(idx, w, h);
        res.lab = C; res.k = C.length / 3; res.passes = out.passes;
        res.hex = []; for (var c = 0; c < res.k; c++) res.hex.push(lab2hex(C[c * 3], C[c * 3 + 1], C[c * 3 + 2]));
        fonts(res, opts.maxFont);
        return res;
      });
  }

  /* ---------------- 6. boundaries at 2x (Scale2x rounds the stair-steps of diagonal edges) ---------------- */
  function scale2x(L, w, h) {
    var W = w * 2, out = new Int32Array(W * h * 2);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var p = y * w + x, P = L[p];
      var A = y > 0 ? L[p - w] : P, B = x < w - 1 ? L[p + 1] : P, Cc = x > 0 ? L[p - 1] : P, D = y < h - 1 ? L[p + w] : P;
      var o = (y * 2) * W + x * 2;
      out[o] = (Cc === A && Cc !== D && A !== B) ? A : P;
      out[o + 1] = (A === B && A !== Cc && B !== D) ? B : P;
      out[o + W] = (D === Cc && D !== B && Cc !== A) ? Cc : P;
      out[o + W + 1] = (B === D && B !== A && D !== Cc) ? D : P;
    }
    return out;
  }
  // 1 where a (sub)pixel touches a different region: a line one image pixel wide at 2x, anti-aliased when drawn down
  function edgeMask(L, w, h) {
    var m = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var p = y * w + x, l = L[p];
      if ((x > 0 && L[p - 1] !== l) || (x < w - 1 && L[p + 1] !== l) || (y > 0 && L[p - w] !== l) || (y < h - 1 && L[p + w] !== l)) m[p] = 1;
    }
    return m;
  }

  /* ---------------- compact storage of the palette-index map ---------------- */
  function encodeIdx(idx) {
    var out = [], n = idx.length, i = 0;
    while (i < n) {
      var v = idx[i], j = i + 1;
      while (j < n && idx[j] === v) j++;
      var len = j - i; out.push(v);
      while (len >= 128) { out.push((len & 127) | 128); len >>>= 7; }
      out.push(len); i = j;
    }
    return Uint8Array.from(out);
  }
  function decodeIdx(bytes, n) {
    var idx = new Uint8Array(n), i = 0, p = 0;
    while (p < bytes.length && i < n) {
      var v = bytes[p++], len = 0, sh = 0, b;
      do { b = bytes[p++]; len |= (b & 127) << sh; sh += 7; } while (b & 128);
      idx.fill(v, i, Math.min(n, i + len)); i += len;
    }
    if (i !== n) throw new Error('bad map');
    return idx;
  }

  var PBN = { version: '1.3.0', run: run, build: build, fonts: fonts, components: components, cleanup: cleanup, kmeans: kmeans,
    nearest: nearest, nearestFocus: nearestFocus, focusSmooth: focusSmooth, feather: feather, bilateral: bilateral, toLab: toLab, modeFilter: modeFilter, renumber: renumber, distanceToEdges: distanceToEdges,
    labelFont: labelFont, scale2x: scale2x, edgeMask: edgeMask, encodeIdx: encodeIdx, decodeIdx: decodeIdx,
    rgb2lab: rgb2lab, lab2rgb: lab2rgb, hex2rgb: hex2rgb, rgb2hex: rgb2hex, hex2lab: hex2lab, lab2hex: lab2hex, mulberry32: mulberry32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = PBN; else root.PBN = PBN;
})(typeof self !== 'undefined' ? self : this);
