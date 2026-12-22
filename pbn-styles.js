/*!
 * pbn-styles.js — paint styles for Pinax (no DOM; runs in browsers and Node)
 * MIT License — Copyright (c) 2026 Brad Stefanov (snicker02)
 * Created with help from Claude AI
 *
 * A style is a pair of per-pixel fields over the paint layer, made once per puzzle and style:
 *   m: Int8   brightness change, -127..127 = -100%..+100% of the colour
 *   w: Uint8  how much white paper shows through / catches the light, 0..255 = 0..1
 * Painting a pixel of colour c at strength k:   c' = c·(1 + k·m/127),  then  c'' = c' + (255 − c')·k·w/255
 * (for styles with lumPaper, dark colours cover the paper more: w is scaled by 0.35 + 0.65·luma).
 * The fields depend only on the region map, the style and a seed, so they are rebuilt identically and never stored.
 *
 *   PBNStyles.list                          [{ id, label }]
 *   PBNStyles.make(id, L, W, H, sc, seed)   -> { id, m, w, lumPaper } | null (flat)
 *     L: region label per layer pixel (W x H), sc: layer pixels per image pixel (1 or 2)
 *   PBNStyles.shade(rgb, m, w, k, lumPaper, out)   one pixel, as the app paints it
 */
(function (root) {
  'use strict';
  var PBN = root.PBN || (typeof require === 'function' ? require('./pbn-core.js') : null);

  var LIST = [
    { id: 'flat', label: 'Flat' },
    { id: 'watercolour', label: 'Watercolour' },
    { id: 'oil', label: 'Oil / impasto' },
    { id: 'pencil', label: 'Coloured pencil' },
    { id: 'marker', label: 'Marker' },
    { id: 'pointillism', label: 'Pointillism' },
    { id: 'glass', label: 'Stained glass' }
  ];

  /* ---------------- noise ---------------- */
  function hash(x, y, s) {
    var h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, s, oct) {
    var t = 0, amp = 0.5, norm = 0;
    for (var i = 0; i < oct; i++) { t += amp * vnoise(x, y, s + i * 101); norm += amp; x *= 2.03; y *= 2.03; amp *= 0.5; }
    return t / norm;
  }
  // a smooth noise field over the whole layer, evaluated on a coarse grid and interpolated (fast)
  function field(W, H, sc, cell, seed, oct, step) {
    step = step || Math.max(1, Math.round(cell * sc / 6));
    var gw = Math.ceil(W / step) + 2, gh = Math.ceil(H / step) + 2, g = new Float32Array(gw * gh), out = new Float32Array(W * H);
    for (var gy = 0; gy < gh; gy++) for (var gx = 0; gx < gw; gx++) g[gy * gw + gx] = fbm(gx * step / (cell * sc), gy * step / (cell * sc), seed, oct);
    for (var y = 0; y < H; y++) {
      var fy = y / step, y0 = fy | 0, ty = fy - y0;
      for (var x = 0; x < W; x++) {
        var fx = x / step, x0 = fx | 0, tx = fx - x0, i = y0 * gw + x0;
        var a = g[i] + (g[i + 1] - g[i]) * tx, b = g[i + gw] + (g[i + gw + 1] - g[i + gw]) * tx;
        out[y * W + x] = a + (b - a) * ty;
      }
    }
    return out;
  }
  // distance (image pixels) from every layer pixel to the nearest edge between regions
  function edgeDist(L, W, H, sc) {
    var D = PBN.distanceToEdges(L, W, H, true), out = new Float32Array(W * H);
    for (var p = 0; p < out.length; p++) out[p] = Math.min(1e4, Math.sqrt(D[p]) / sc);
    return out;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  /* ---------------- the styles ---------------- */
  // each maker fills M (-1..1) and Wt (0..1) for every pixel
  var MAKERS = {
    // soft uneven wash, pigment pooling darker at the edges, paper grain
    watercolour: function (L, W, H, sc, seed, M, Wt) {
      var d = edgeDist(L, W, H, sc), wash = field(W, H, sc, 38, seed, 4), bloom = field(W, H, sc, 11, seed + 7, 3), grain = field(W, H, sc, 1.6, seed + 13, 2, 1);
      for (var p = 0; p < M.length; p++) {
        var pool = Math.exp(-d[p] / 1.6), mid = 1 - Math.exp(-d[p] / 7);
        M[p] = -0.16 * (wash[p] - 0.5) * 2 - 0.30 * pool - 0.07 * (bloom[p] - 0.5) * 2 - 0.06 * (grain[p] - 0.5) * 2;
        Wt[p] = clamp(0.10 + 0.30 * mid * sstep(0.35, 0.8, wash[p]) + 0.12 * (grain[p] - 0.3) - 0.25 * pool, 0, 0.6);
      }
    },
    // brush strokes along a flowing direction field, lit from the upper left
    oil: function (L, W, H, sc, seed, M, Wt) {
      var ang = field(W, H, sc, 120, seed, 3), wob = field(W, H, sc, 30, seed + 3, 2);
      // white noise smeared along the stroke direction (line integral convolution), at image resolution
      var w1 = Math.ceil(W / sc), h1 = Math.ceil(H / sc), wn = new Float32Array(w1 * h1), lic = new Float32Array(w1 * h1), LEN = 11;
      for (var i = 0; i < wn.length; i++) wn[i] = 0.65 * vnoise((i % w1) / 1.7, ((i / w1) | 0) / 1.7, seed + 29) + 0.35 * hash(i % w1, (i / w1) | 0, seed + 31);   // bristle-sized lumps
      for (var y = 0; y < h1; y++) for (var x = 0; x < w1; x++) {
        var q = Math.min(H - 1, y * sc) * W + Math.min(W - 1, x * sc), th = (ang[q] * 1.7 + wob[q] * 0.35) * Math.PI;
        var dx = Math.cos(th), dy = Math.sin(th), s = 0, n = 0;
        for (var t = -LEN; t <= LEN; t++) {
          var sx = Math.round(x + dx * t), sy = Math.round(y + dy * t);
          if (sx < 0 || sy < 0 || sx >= w1 || sy >= h1) continue;
          s += wn[sy * w1 + sx]; n++;
        }
        lic[y * w1 + x] = s / n;
      }
      // contrast-stretch the smear, then light it
      var mean = 0; for (i = 0; i < lic.length; i++) mean += lic[i]; mean /= lic.length;
      for (var p = 0; p < M.length; p++) {
        var X = (p % W) / sc, Y = ((p / W) | 0) / sc, xi = Math.min(w1 - 2, X | 0), yi = Math.min(h1 - 2, Y | 0), fx = X - xi, fy = Y - yi;
        var a = lic[yi * w1 + xi], b = lic[yi * w1 + xi + 1], c = lic[(yi + 1) * w1 + xi], e = lic[(yi + 1) * w1 + xi + 1];
        var h0 = a + (b - a) * fx + (c - a) * fy + (a - b - c + e) * fx * fy;
        var hx = (b - a) + (a - b - c + e) * fy, hy = (c - a) + (a - b - c + e) * fx;
        var lit = -(hx + hy) * 2.3;   // light from the upper left
        var v = (h0 - mean) * 3.0;
        M[p] = clamp(0.18 * v + 0.45 * lit, -0.38, 0.3);
        Wt[p] = clamp(lit * 0.9 - 0.06, 0, 0.35);
      }
    },
    // diagonal hatching (crossed where the pencil presses harder) with paper between the strokes
    pencil: function (L, W, H, sc, seed, M, Wt) {
      var wob = field(W, H, sc, 26, seed, 3), press = field(W, H, sc, 40, seed + 5, 3), grain = field(W, H, sc, 1.3, seed + 9, 2, 1);
      for (var p = 0; p < M.length; p++) {
        var x = (p % W) / sc, y = ((p / W) | 0) / sc;
        var l1 = 0.5 + 0.5 * Math.cos(2 * Math.PI * ((x + y) / 2.4 + wob[p] * 1.4));
        var l2 = 0.5 + 0.5 * Math.cos(2 * Math.PI * ((x - y) / 2.9 + wob[p] * 1.1));
        var c1 = sstep(0.25, 0.75, l1) * (0.75 + 0.25 * press[p]), c2 = sstep(0.45, 0.85, l2) * sstep(0.45, 0.75, press[p]);
        var cov = Math.max(c1, c2 * 0.8) * (0.8 + 0.2 * grain[p]);
        M[p] = -0.14 * cov;
        Wt[p] = clamp((1 - cov) * 0.62 + (grain[p] - 0.5) * 0.12, 0, 0.75);
      }
    },
    // even ink laid in wide strokes: darker where the strokes overlap and where ink pools at the edges
    marker: function (L, W, H, sc, seed, M, Wt) {
      var d = edgeDist(L, W, H, sc), bend = field(W, H, sc, 90, seed, 2), streak = field(W, H, sc, 3, seed + 4, 2);
      for (var p = 0; p < M.length; p++) {
        var x = (p % W) / sc, y = ((p / W) | 0) / sc;
        var band = y / 12 + bend[p] * 2.5 + x * 0.03, f = band - Math.floor(band);
        var overlap = sstep(0.0, 0.06, f) * (1 - sstep(0.2, 0.32, f));
        M[p] = -0.10 * overlap - 0.06 * (streak[p] - 0.5) * 2 - 0.16 * Math.exp(-d[p] / 1.1);
        Wt[p] = 0.03 + 0.04 * (1 - overlap) * streak[p];
      }
    },
    // dots of colour on a jittered grid; pale paper between them
    pointillism: function (L, W, H, sc, seed, M, Wt) {
      var CELL = 3.1, R = 1.45;
      for (var p = 0; p < M.length; p++) {
        var x = (p % W + 0.5) / sc, y = (((p / W) | 0) + 0.5) / sc, cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), best = 1e9, bh = 0, br = R;
        for (var j = -1; j <= 1; j++) for (var i = -1; i <= 1; i++) {
          var gx = cx + i, gy = cy + j, h1 = hash(gx, gy, seed), h2 = hash(gx, gy, seed + 1), h3 = hash(gx, gy, seed + 2);
          var px = (gx + 0.15 + 0.7 * h1) * CELL, py = (gy + 0.15 + 0.7 * h2) * CELL, dd = (x - px) * (x - px) + (y - py) * (y - py);
          if (dd < best) { best = dd; bh = h3; br = R * (0.8 + 0.4 * h1); }
        }
        var inDot = 1 - sstep(br - 0.45, br + 0.25, Math.sqrt(best));
        M[p] = inDot * (bh - 0.5) * 0.34;
        Wt[p] = (1 - inDot) * 0.72;
      }
    },
    // dark leading along every edge, glass that glows in the middle, a few streaks of light
    glass: function (L, W, H, sc, seed, M, Wt) {
      var d = edgeDist(L, W, H, sc), mott = field(W, H, sc, 12, seed, 3), sheen = field(W, H, sc, 50, seed + 3, 2);
      for (var p = 0; p < M.length; p++) {
        var x = (p % W) / sc, y = ((p / W) | 0) / sc, lead = 1 - sstep(1.1, 1.9, d[p]), glow = sstep(0, 12, d[p]);
        var streak = Math.pow(Math.max(0, Math.sin((x * 0.6 - y) / 7 + sheen[p] * 6)), 14);
        M[p] = lead * -0.88 + (1 - lead) * (-0.22 + 0.32 * glow + 0.16 * (mott[p] - 0.5) * 2);
        Wt[p] = (1 - lead) * clamp(0.05 + 0.3 * streak * glow, 0, 0.4);
      }
    }
  };

  function make(id, L, W, H, sc, seed) {
    var fn = MAKERS[id];
    if (!fn) return null;
    var n = W * H, Mf = new Float32Array(n), Wf = new Float32Array(n);
    fn(L, W, H, sc, (seed >>> 0) || 1, Mf, Wf);
    var m = new Int8Array(n), w = new Uint8Array(n);
    for (var p = 0; p < n; p++) { m[p] = Math.round(clamp(Mf[p], -1, 1) * 127); w[p] = Math.round(clamp(Wf[p], 0, 1) * 255); }
    return { id: id, m: m, w: w, lumPaper: id === 'pencil' || id === 'pointillism' };
  }
  function shade(rgb, m, w, k, lumPaper, out) {
    var mm = 1 + k * m / 127, ww = k * w / 255;
    if (lumPaper) ww *= 0.35 + 0.65 * (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    for (var i = 0; i < 3; i++) { var v = rgb[i] * mm; v += (255 - v) * ww; out[i] = v < 0 ? 0 : v > 255 ? 255 : v; }
    return out;
  }

  var API = { list: LIST, make: make, shade: shade, version: '1.3.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.PBNStyles = API;
})(typeof self !== 'undefined' ? self : this);
