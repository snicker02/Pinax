// Test images drawn with node-canvas: a high-resolution "photo", a flat illustration and a low-contrast image.
const { createCanvas } = require('canvas');
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function photo(W = 2400, H = 1600) {
  const c = createCanvas(W, H), g = c.getContext('2d'), r = rng(7);
  let gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#3b6fb6'); gr.addColorStop(0.55, '#f2c48a'); gr.addColorStop(1, '#2e4a1f');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { g.fillStyle = `hsla(${r() * 360},${30 + r() * 60}%,${20 + r() * 60}%,${0.2 + r() * 0.6})`; g.beginPath(); g.ellipse(r() * W, r() * H, 10 + r() * 220, 10 + r() * 160, r() * 3, 0, 7); g.fill(); }
  const d = g.getImageData(0, 0, W, H);
  for (let i = 0; i < d.data.length; i += 4) { const n = (r() - 0.5) * 34; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
  g.putImageData(d, 0, 0); return c;
}
function flat(W = 1200, H = 900) {
  const c = createCanvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#9fd3f0'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(950, 170, 110, 0, 7); g.fill();
  g.fillStyle = '#4caf50'; g.beginPath(); g.moveTo(0, 650); g.quadraticCurveTo(400, 420, 1200, 640); g.lineTo(1200, 900); g.lineTo(0, 900); g.fill();
  g.fillStyle = '#c0392b'; g.fillRect(300, 430, 260, 200); g.fillStyle = '#6d3b1a'; g.beginPath(); g.moveTo(280, 440); g.lineTo(430, 320); g.lineTo(580, 440); g.fill();
  g.fillStyle = '#fff'; g.fillRect(340, 480, 60, 60); g.fillRect(460, 480, 60, 60);
  g.strokeStyle = '#222'; g.lineWidth = 2; for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(40 + i * 90, 800); g.lineTo(60 + i * 90, 700); g.stroke(); }
  g.font = 'bold 60px sans-serif'; g.fillStyle = '#8e44ad'; g.fillText('Hello', 700, 820);
  return c;
}
function lowContrast(W = 1000, H = 750) {
  const c = createCanvas(W, H), g = c.getContext('2d'), r = rng(3);
  g.fillStyle = '#8a8580'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { const v = 120 + r() * 30; g.fillStyle = `rgb(${v + 6},${v},${v - 4})`; g.beginPath(); g.arc(r() * W, r() * H, 15 + r() * 120, 0, 7); g.fill(); }
  const d = g.getImageData(0, 0, W, H); for (let i = 0; i < d.data.length; i += 4) { const n = (r() - 0.5) * 8; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
  g.putImageData(d, 0, 0); return c;
}
function downscale(src, long) {
  const s = Math.min(1, long / Math.max(src.width, src.height)), w = Math.round(src.width * s), h = Math.round(src.height * s);
  const c = createCanvas(w, h); c.getContext('2d').drawImage(src, 0, 0, w, h); return c;
}
module.exports = { photo, flat, lowContrast, downscale };
