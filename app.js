/*!
 * Pinax — paint by numbers from your own pictures
 * MIT License — Copyright (c) 2026 Brad Stefanov (snicker02)
 * Created with help from Claude AI
 */
(function () {
  'use strict';
  var APP = 'Pinax', VERSION = '1.6.0', NS = 'Pinax.';
  var PBN = window.PBN, STY = window.PBNStyles;

  var PRESETS = {
    classic: ['#ffffff', '#000000', '#7f7f7f', '#c8c8c8', '#e2231a', '#9e1b1b', '#f7931e', '#ffd200', '#fff3a6', '#8cc63f', '#1e8a3c', '#0b5c2c', '#29abe2', '#0b4f9c', '#1b1464', '#8e44ad', '#f49ac1', '#d4145a', '#8b5a2b', '#5a3a1a', '#d9b38c', '#f4d9c6', '#7fd3c6', '#2f6f73'],
    pastel: ['#fbf8f3', '#f7c5cc', '#f9d9b6', '#fbefb1', '#d4f0c0', '#b8e6d8', '#bfe0f5', '#c9cdf3', '#e1c9f0', '#f3c9e2', '#d9c2b0', '#c8c8c8', '#9fa9b8', '#a3c4a8', '#e9b8a4', '#7f8fa6'],
    earth: ['#f3ead8', '#e3cfa6', '#c9a66b', '#a67c45', '#7a5230', '#4e3423', '#2b1f17', '#a6a37a', '#6f7d4f', '#45563a', '#7d8f8c', '#3f5552', '#b8643c', '#8a3b25', '#d8b48a', '#5d5a55', '#9a948a', '#c7c2b8'],
    vivid: ['#ffffff', '#111111', '#ff1744', '#ff9100', '#ffea00', '#76ff03', '#00e676', '#1de9b6', '#00b0ff', '#2979ff', '#651fff', '#d500f9', '#ff4081', '#8d6e63', '#9e9e9e', '#00838f'],
    portrait: ['#fdf1e8', '#f6d9c4', '#eebf9f', '#e0a57f', '#c98a64', '#a96d4b', '#86513a', '#5e3a29', '#3b261c', '#1e1410', '#c9867a', '#a8574d', '#7a8fa8', '#4a5d75', '#c7c0b8', '#6e6a66', '#e8d9b5', '#9a7b4f'],
    grey: ['#ffffff', '#e6e6e6', '#cccccc', '#b3b3b3', '#999999', '#808080', '#666666', '#4d4d4d', '#333333', '#1a1a1a', '#000000']
  };
  var SMOOTH_NAMES = ['Off', 'Light', 'Medium', 'Strong'];
  var DEF = { size: 900, smooth: 1, colors: 16, palMode: 'image', minSize: 60, thin: true, focusColors: 8 };
  var DEFV = { line: 0.7, lab: 1, labMin: 7, num: true, under: false, underA: 0.3, prev: false, hi: false, anim: true, confirm: true, full: false, style: 'flat', styleK: 1, swipe: false, fmSize: 30, blend: 0.4 };

  // Easy / Medium / Detailed: one choice that sets the four settings below
  var DETAIL = {
    easy: { size: 900, smooth: 2, colors: 10, minSize: 300, thin: true },
    medium: { size: 900, smooth: 1, colors: 16, minSize: 60, thin: true },
    detailed: { size: 900, smooth: 1, colors: 30, minSize: 25, thin: true }
  };

  /* ---------------- small helpers ---------------- */
  function $(id) { return document.getElementById(id); }
  function lsGet(k, d) { try { var v = localStorage.getItem(NS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function lsSet(k, v) { localStorage.setItem(NS + k, JSON.stringify(v)); }   // throws when storage is full
  function lsTry(k, v) { try { lsSet(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { localStorage.removeItem(NS + k); } catch (e) {} }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function frame() { return new Promise(function (r) { requestAnimationFrame(function () { setTimeout(r, 0); }); }); }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function inkFor(hex) { var c = PBN.hex2rgb(hex); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) > 150 ? '#141414' : '#ffffff'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fileName(ext) {
    if (window.SnickerUI && SnickerUI.fileName) return SnickerUI.fileName(ext);
    var d = new Date();
    return APP + ' ' + String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1) + pad(d.getDate()) + pad(d.getHours()) + pad(d.getMinutes()) + '.' + ext;
  }
  function b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(s) { var t = atob(s), b = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; }
  function canZip() { return typeof window.CompressionStream === 'function' && typeof window.DecompressionStream === 'function' && typeof window.Response === 'function'; }
  function zip(bytes, inflate) {
    var cs = inflate ? new DecompressionStream('deflate-raw') : new CompressionStream('deflate-raw');
    var out = new Response(new Blob([bytes]).stream().pipeThrough(cs)).arrayBuffer();
    return out.then(function (b) { return new Uint8Array(b); });
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function makeCanvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  /* ---------------- state ---------------- */
  var S = Object.assign({}, DEF, lsGet('settings', {}));    // pipeline settings in effect
  var V = Object.assign({}, DEFV, lsGet('view', {}));       // live view settings
  var P = null;                                             // the open puzzle
  var H = { undo: [], redo: [] };
  var view = { s: 1, tx: 0, ty: 0, fitted: true };
  var anims = [], flash = null, hint = null, viewAnim = null, busy = false, pending = false, seedBump = 0;
  var cv = $('cv'), ctx = cv.getContext('2d'), dpr = 1;

  /* ---------------- kit (desktop palettes, phone tabs) or a plain fallback ---------------- */
  var kit = null, applyBtn = document.createElement('button');
  applyBtn.type = 'button'; applyBtn.className = 'pnx-apply'; applyBtn.textContent = 'Apply'; applyBtn.title = 'Apply the changed settings (Enter)'; applyBtn.hidden = true;
  applyBtn.addEventListener('click', function () { applySettings(); });

  var guideBtn = document.createElement('button');
  guideBtn.type = 'button'; guideBtn.className = 'pnx-guidebtn'; guideBtn.title = 'How to play (G)'; guideBtn.setAttribute('aria-label', 'Guide: how to play');
  guideBtn.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.6C6.6 2.5 4.6 2.2 2 2.4v10c2.6-.2 4.6.1 6 1.2 1.4-1.1 3.4-1.4 6-1.2v-10c-2.6-.2-4.6.1-6 1.2zM8 3.6v10"/></svg><span>Guide</span>';
  guideBtn.addEventListener('click', function () { openGuide(); });

  // the guide: a legend of the view's buttons, built from the buttons themselves so it always matches
  function openGuide() {
    var lg = $('guideLegend'); lg.innerHTML = '';
    {
      ['tZoomOut', 'tZoomIn', 'tFit', 'tSwipe', 'tHi', 'tHint', 'tUndo', 'tNum', 'tUnder', 'tPrev', 'tFull'].forEach(function (id) {
        var b = $(id); if (!b || b.classList.contains('sk-lv-off')) return;
        var row = document.createElement('div'); row.className = 'pnx-lg';
        var ic = document.createElement('span'); ic.className = 'pnx-lgi'; ic.appendChild(b.querySelector('svg').cloneNode(true));
        var tx = document.createElement('span'); tx.textContent = b.title.replace(/\s*\([^)]*\)\s*$/, '');
        row.appendChild(ic); row.appendChild(tx); lg.appendChild(row);
      });
    }
    $('guide').hidden = false; $('guide').querySelector('.pnx-guidecard').scrollTop = 0;
    try { $('guideX').focus({ preventScroll: true }); } catch (e) {}
  }
  function closeGuide() { $('guide').hidden = true; }

  function initShell() {
    if (window.SnickerKit) {
      try {
        kit = SnickerKit.create({
          app: APP, version: VERSION, viewer: $('viewer'),
          about: 'Turn any picture into a paint-by-numbers puzzle. Pick a color below the picture and tap the regions with its number. Your puzzles are saved on this device.',
          sections: [
            { id: 'picture', title: 'Picture', icon: 'camera', el: $('secImage') },
            { id: 'palette', title: 'Palette', icon: 'color', el: $('secPalette') },
            { id: 'paint', title: 'Paint', icon: 'brush', el: $('secPaint') },
            { id: 'focus', title: 'Focus', icon: 'sparkle', el: $('secFocus') },
            { id: 'regions', title: 'Regions', icon: 'shape', el: $('secRegions') },
            { id: 'view', title: 'View', icon: 'lens', el: $('secView') },
            { id: 'puzzles', title: 'Puzzles', icon: 'layers', el: $('secPuzzles') }
          ],
          actions: { open: function () { $('fPick').click(); }, reset: function () { resetAll(); }, shelf: function () { /* SnickerShelf.mount listens to the button */ } },
          presets: false, presetFiles: false,
          levels: {
            simple: ['top.open', 'top.export', 'detail', 'tool.undo', 'tool.hi', 'tool.fit', 'guide'],
            labels: { open: 'Choose picture', export: 'Save' },
            save: function () { if (P) exportArt({ w: P.w * 2, h: P.h * 2, ext: 'png', mime: 'image/png' }, 'art'); else toast('Choose a picture first'); },
            items: [
              { id: 'detail', label: 'Easy, Medium, Detailed', tip: 'One choice for colors and shape size', els: [$('detail')] },
              { id: 'tool.undo', label: 'Undo', els: [$('tUndo')] }, { id: 'tool.redo', label: 'Redo', els: [$('tRedo')] },
              { id: 'tool.hint', label: 'Find what’s left', tip: 'Takes you to a shape you still need', els: [$('tHint')] },
              { id: 'tool.hi', label: 'Highlight this color', tip: 'Lights up every shape you still need in the selected color', els: [$('tHi')] },
              { id: 'tool.zoom', label: 'Zoom buttons', els: [$('tZoomOut'), $('tZoomIn')] }, { id: 'tool.fit', label: 'Whole picture', tip: 'Zoom back out to fit the view', els: [$('tFit')] },
              { id: 'tool.swipe', label: 'Swipe to fill', tip: 'Drag across shapes to paint them', els: [$('tSwipe')] },
              { id: 'tool.num', label: 'Numbers on / off', els: [$('tNum')] }, { id: 'tool.under', label: 'Original underneath', tip: 'Your picture shows faintly under the puzzle', els: [$('tUnder')] },
              { id: 'tool.prev', label: 'Finished preview', tip: 'Shows the finished colors', els: [$('tPrev')] }, { id: 'tool.full', label: 'Full view', tip: 'Gives the picture the whole screen', els: [$('tFull')] },
              { id: 'recolor', label: 'Hold a shape to change its number', els: [] },
              { id: 'guide', label: 'Guide', group: 'Top bar', tip: 'How to play', els: [guideBtn] }
            ],
            same: { cSwipe: 'tool.swipe', cNum: 'tool.num', cUnder: 'tool.under', cPrev: 'tool.prev', cHi: 'tool.hi' },
            ignore: ['sSize', 'sSmooth', 'sColors', 'sMin', 'cThin', 'cConfirm', 'cAnim'],   // the first five belong to Easy / Medium / Detailed
            onReset: function () { applySettings(); },
            onChange: function () { syncTools(); }
          },
          history: { undo: undo, redo: redo, state: function () { return { undo: H.undo.length > 0, redo: H.redo.length > 0 }; } },
          export: {
            run: function (o) { exportArt(o, 'art'); },
            source: function () { return P ? [P.w * 2, P.h * 2] : [1800, 1200]; },
            aspect: function () { return P ? P.w / P.h : 1.5; },
            extra: [{ label: 'Printable template (PNG)', run: function (o) { exportArt(o, 'template'); } },
                    { label: 'Finished colors', run: function (o) { exportArt(o, 'preview'); } }]
          },
          keys: [['Tap / click', 'Paint the region with the selected color'], ['Hold / right-click', 'Give a region another number'],
            ['← →', 'Previous / next color'], ['H · I', 'Highlight this color · Find what’s left'], ['N · O · P', 'Numbers · Original underneath · Finished preview'], ['+ · − · 0', 'Zoom in · Zoom out · Fit the picture'], ['S', 'Swipe to fill on / off'], ['G', 'Guide: how to play'], ['F', 'Mark focus areas (B brush · E eraser · [ ] size · Enter done)'], ['Enter', 'Apply changed settings']]
        });
        kit.addTop(guideBtn);
        kit.addTop(applyBtn);
        $('panels').hidden = true;
        return;
      } catch (e) { console.warn('snicker-kit failed; using the plain layout', e); kit = null; }
    }
    // plain layout when the kit can't load (offline, file://)
    document.body.classList.add('pnx-nokit');
    var bar = document.createElement('div'); bar.className = 'pnx-bar';
    bar.innerHTML = '<b>Pinax</b><button type="button" data-a="open">Open</button><button type="button" data-a="art">Save PNG</button>' +
      '<button type="button" data-a="template">Template PNG</button><button type="button" data-a="undo">Undo</button><button type="button" data-a="redo">Redo</button><span data-snicker-theme></span>';
    bar.addEventListener('click', function (e) {
      var a = e.target.closest('button') && e.target.closest('button').dataset.a; if (!a) return;
      if (a === 'open') $('fPick').click(); else if (a === 'undo') undo(); else if (a === 'redo') redo();
      else if (P) exportArt({ w: P.w * 2, h: P.h * 2, ext: 'png', mime: 'image/png' }, a);
    });
    bar.appendChild(guideBtn); bar.appendChild(applyBtn);
    document.body.insertBefore(bar, document.body.firstChild);
  }
  function shown(id) { return !kit || kit.itemShown(id); }   // is this tool part of the setup on screen?
  function toast(msg) {
    if (kit) return kit.toast(msg);
    var t = $('pnxToast');
    if (!t) { t = document.createElement('div'); t.id = 'pnxToast'; t.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#17181c;color:#e6e6ea;border:1px solid #33353d;padding:8px 14px;border-radius:10px;z-index:99;font:13px system-ui;transition:opacity .3s;pointer-events:none;max-width:90vw;text-align:center'; document.body.appendChild(t); }
    t.textContent = msg; t.style.opacity = 1; clearTimeout(t._t); t._t = setTimeout(function () { t.style.opacity = 0; }, 2200);
  }

  /* ---------------- settings controls ---------------- */
  var PIPE = ['sSize', 'sSmooth', 'sColors', 'sMin', 'cThin', 'sPalMode', 'sFocusCols'];
  function readouts() {
    $('sSizeV').textContent = $('sSize').value + ' px';
    $('sSmoothV').textContent = SMOOTH_NAMES[+$('sSmooth').value];
    $('sColorsV').textContent = $('sColors').value;
    $('sMinV').textContent = $('sMin').value + ' px';
    $('sLineV').textContent = Math.round($('sLine').value * 100) + '%';
    $('sLabV').textContent = Math.round($('sLab').value * 100) + '%';
    $('sLabMinV').textContent = $('sLabMin').value + ' px';
    $('sUnderV').textContent = Math.round($('sUnder').value * 100) + '%';
    $('sStyleKV').textContent = Math.round($('sStyleK').value * 100) + '%';
    $('sFocusColsV').textContent = $('sFocusCols').value;
    $('sBlendV').textContent = +$('sBlend').value ? Math.round($('sBlend').value * 100) + '%' : 'Off';
    $('fmSizeV').textContent = $('fmSize').value + ' px';
    var c = controlsToSettings();
    $('detail').querySelectorAll('button').forEach(function (b) {
      var d = DETAIL[b.dataset.d], on = Object.keys(d).every(function (k) { return c[k] === d[k]; });
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    });
    kitSync();
  }
  // snicker-kit redraws its own copy of a control on an input event inside the section; set from code, nothing fires, so nudge it
  var kitSyncT = 0;
  function kitSync() {
    if (!kit || kitSyncT) return;
    kitSyncT = setTimeout(function () {
      kitSyncT = 0;
      ['sSize', 'sPalMode', 'sStyle', 'sLine', 'cNum', 'sFocusCols'].forEach(function (id) { var el = $(id); if (el && el.parentNode) el.parentNode.dispatchEvent(new Event('input', { bubbles: true })); });
    }, 0);
  }
  function settingsToControls(s) {
    $('sSize').value = s.size; $('sSmooth').value = s.smooth; $('sColors').value = s.colors; $('sMin').value = s.minSize;
    $('cThin').checked = !!s.thin; $('sPalMode').value = s.palMode; $('sFocusCols').value = s.focusColors || DEF.focusColors;
    if ($('sPalMode').value !== s.palMode) $('sPalMode').value = 'image';
    $('sColors').disabled = s.palMode === 'locked';
    readouts();
  }
  function controlsToSettings() {
    return { size: +$('sSize').value, smooth: +$('sSmooth').value, colors: +$('sColors').value, minSize: +$('sMin').value, thin: $('cThin').checked, palMode: $('sPalMode').value, focusColors: +$('sFocusCols').value };
  }
  function viewToControls() {
    $('sLine').value = V.line; $('sLab').value = V.lab; $('sLabMin').value = V.labMin; $('sUnder').value = V.underA;
    $('sStyleK').value = V.styleK; $('sStyle').value = V.style; $('cSwipe').checked = V.swipe; $('sBlend').value = V.blend;
    $('cNum').checked = V.num; $('cUnder').checked = V.under; $('cPrev').checked = V.prev; $('cHi').checked = V.hi; $('cAnim').checked = V.anim; $('cConfirm').checked = V.confirm;
    readouts(); syncTools();
  }
  function saveView() { lsTry('view', V); }
  function setView(k, v) {
    V[k] = v; saveView();
    var map = { num: 'cNum', under: 'cUnder', prev: 'cPrev', hi: 'cHi', swipe: 'cSwipe' };
    if (map[k]) $(map[k]).checked = v;
    if (k === 'hi') buildHighlight();
    if (k === 'prev' && v) ensurePreview();
    syncTools(); requestDraw();
  }
  function syncTools() {
    $('tNum').classList.toggle('on', V.num); $('tUnder').classList.toggle('on', V.under); $('tPrev').classList.toggle('on', V.prev); $('tHi').classList.toggle('on', V.hi);
    $('tSwipe').classList.toggle('on', V.swipe);
    $('tFull').classList.toggle('on', document.body.classList.contains('pnx-full') || document.body.classList.contains('sk-clean'));
    $('tUndo').disabled = !H.undo.length; $('tRedo').disabled = !H.redo.length;
    $('tUnder').disabled = !(P && P.src);
    if (kit) kit.syncHistory();
  }
  function markPending() {
    var s = controlsToSettings();
    $('sColors').disabled = s.palMode === 'locked';
    pending = JSON.stringify(s) !== JSON.stringify(S);
    if (!P) { if (pending) { S = s; lsTry('settings', S); pending = false; } applyBtn.hidden = true; return; }
    if (V.confirm) applyBtn.hidden = !pending;
    else if (pending) { clearTimeout(markPending.t); markPending.t = setTimeout(applySettings, 300); }
  }
  function wireControls() {
    PIPE.forEach(function (id) {
      $(id).addEventListener('input', function () { readouts(); if (V.confirm) markPending(); });
      $(id).addEventListener('change', function () { readouts(); markPending(); });
    });
    function live(id, key, num) { $(id).addEventListener('input', function () { V[key] = num ? +$(id).value : $(id).checked; readouts(); saveView(); if (key === 'lab' && P) { PBN.fonts(P.res, P.maxFont); } requestDraw(); }); }
    live('sLine', 'line', true); live('sLab', 'lab', true); live('sLabMin', 'labMin', true); live('sUnder', 'underA', true);
    [['cNum', 'num'], ['cUnder', 'under'], ['cPrev', 'prev'], ['cHi', 'hi'], ['cAnim', 'anim'], ['cSwipe', 'swipe']].forEach(function (a) {
      $(a[0]).addEventListener('change', function () { setView(a[1], $(a[0]).checked); });
    });
    // paint style: changes only how painted regions look, so it applies right away
    STY.list.forEach(function (o) { var op = document.createElement('option'); op.value = o.id; op.textContent = o.label; $('sStyle').appendChild(op); });
    $('sStyle').value = V.style;
    $('sStyle').addEventListener('change', function () { setStyle($('sStyle').value); });
    var kT = 0;
    $('sStyleK').addEventListener('input', function () {
      V.styleK = +$('sStyleK').value; readouts(); saveView();
      if (P) { P.styleK = V.styleK; if (!kT) kT = requestAnimationFrame(function () { kT = 0; repaintFill(); P.prevDirty = true; if (V.prev) ensurePreview(); requestDraw(); saveStateSoon(); }); }
    });
    $('bFocus').onclick = function () { focusStart(); };
    $('bFocusClear').onclick = function () { if (!P || !P.focus) return toast('There are no focus areas'); focusApply(null); };
    $('fmBrush').onclick = function () { focusTool(false); }; $('fmErase').onclick = function () { focusTool(true); };
    $('fmUndo').onclick = focusUndo; $('fmClear').onclick = focusClearAll;
    $('fmCancel').onclick = focusCancel; $('fmDone').onclick = focusDone;
    $('fmSize').addEventListener('input', function () { V.fmSize = +$('fmSize').value; saveView(); readouts(); requestDraw(); });
    $('fmSize').value = V.fmSize || 30;
    $('sBlend').value = V.blend; var blT = 0;
    $('sBlend').addEventListener('input', function () {
      V.blend = +$('sBlend').value; saveView(); readouts();
      if (P && P.focus) clearTimeout(blT), blT = setTimeout(function () { blT = 0; blendSetup(); P.prevDirty = true; if (V.prev) ensurePreview(); requestDraw(); }, 220);
    });
    $('bStyleAll').onclick = function () { if (P) showStyleSheet(); else toast('Load a picture first'); };
    $('cConfirm').addEventListener('change', function () {
      V.confirm = $('cConfirm').checked; saveView();
      if (!V.confirm && pending) applySettings(); else applyBtn.hidden = !pending;
    });
    $('bPick').onclick = $('wPick').onclick = $('bNew').onclick = function () { $('fPick').click(); };
    $('bCam').onclick = $('wCam').onclick = function () { $('fCam').click(); };
    $('bSample').onclick = $('wSample').onclick = function () { loadSample(); };
    $('fPick').addEventListener('change', function () { var f = this.files[0]; this.value = ''; if (f) loadFile(f); });
    $('fCam').addEventListener('change', function () { var f = this.files[0]; this.value = ''; if (f) loadFile(f); });
    $('bRegen').onclick = function () {
      if (!P) return toast('Load a picture first');
      seedBump++;
      $('sPalMode').value = 'image'; $('sColors').disabled = false;
      applySettings(true);
    };
    $('bResetCols').onclick = function () {
      if (!P) return;
      P.colors = P.base.slice(); afterColors(); renderPalList(); toast('Colors back to the palette found in the picture');
    };
    $('bExpTpl').onclick = function () { if (P) exportArt({ w: P.w * 2, h: P.h * 2, ext: 'png', mime: 'image/png' }, 'template'); else toast('Load a picture first'); };
    $('detail').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || busy) return;
      settingsToControls(Object.assign(controlsToSettings(), DETAIL[b.dataset.d]));
      if (P) applySettings(); else markPending();
    });
    // tools on the view
    $('tFit').onclick = function () { fitView(true); };
    $('tZoomIn').onclick = function () { zoomStep(1.6); };
    $('tZoomOut').onclick = function () { zoomStep(1 / 1.6); };
    $('tSwipe').onclick = function () { setView('swipe', !V.swipe); toast(V.swipe ? 'Swipe to fill: drag across regions to paint them · two fingers move' : 'Swipe to fill off: dragging moves the picture'); };
    $('tHi').onclick = function () { setView('hi', !V.hi); };
    $('tHint').onclick = giveHint;
    $('tUndo').onclick = undo; $('tRedo').onclick = redo;
    $('tNum').onclick = function () { setView('num', !V.num); };
    $('tUnder').onclick = function () { setView('under', !V.under); };
    $('tPrev').onclick = function () { setView('prev', !V.prev); };
    $('tFull').onclick = toggleFull;
    $('recolorX').onclick = closeRecolor;
    $('guideX').onclick = closeGuide; $('guideGo').onclick = closeGuide; $('wGuide').onclick = openGuide;
    $('guide').addEventListener('pointerdown', function (e) { if (e.target === $('guide')) closeGuide(); });
    $('stylesX').onclick = function () { $('styles').hidden = true; };
    $('styles').addEventListener('pointerdown', function (e) { if (e.target === $('styles')) $('styles').hidden = true; });
    $('stylesGrid').addEventListener('click', function (e) { var b = e.target.closest('.pnx-stylecard'); if (!b) return; $('styles').hidden = true; $('sStyle').value = b.dataset.id; setStyle(b.dataset.id); });
    $('recolor').addEventListener('pointerdown', function (e) { if (e.target === $('recolor')) closeRecolor(); });
    $('recolorReset').onclick = function () { var r = $('recolor')._r; if (r != null) setRegionNumber(r, P.origColor[r], true); closeRecolor(); };
    $('dSave').onclick = function () { exportArt({ w: P.w * 2, h: P.h * 2, ext: 'png', mime: 'image/png' }, 'art'); };
    $('dLook').onclick = function () { $('done').hidden = true; fitView(true); };
    // Enter applies pending settings (not while typing or on a button)
    document.addEventListener('keydown', function (e) {
      var t = e.target, tag = t && t.tagName;
      var typing = tag === 'TEXTAREA' || (tag === 'INPUT' && !/^(range|checkbox|color|radio)$/.test(t.type)) || (t && t.isContentEditable);
      if (FM.on && !typing) {
        if (e.key === 'Enter') { e.preventDefault(); focusDone(); return; }
        if (e.key === 'Escape') { e.preventDefault(); focusCancel(); return; }
        if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); focusUndo(); return; }
        var fk = e.key.toLowerCase();
        if (fk === 'b') focusTool(false); else if (fk === 'e') focusTool(true);
        else if (e.key === '[' || e.key === ']') { var sz = $('fmSize'); sz.value = +sz.value + (e.key === ']' ? 6 : -6); sz.dispatchEvent(new Event('input')); }
        else if (e.key === '+' || e.key === '=') zoomStep(1.6); else if (e.key === '-' || e.key === '_') zoomStep(1 / 1.6); else if (fk === '0') fitView(true);
        else return;
        e.preventDefault(); return;
      }
      if (e.key === 'Enter') { if (pending && !typing && tag !== 'BUTTON' && tag !== 'SELECT') { e.preventDefault(); applySettings(); } return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) {
        if (!kit && (e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
        return;
      }
      if (e.key === 'Escape') { if (!$('swcol').hidden) closeSwCol(); else if (!$('guide').hidden) closeGuide(); else if (!$('styles').hidden) $('styles').hidden = true; else if (!$('recolor').hidden) closeRecolor(); else if (!$('done').hidden) $('done').hidden = true; return; }
      if (!P) return;
      var k = e.key.toLowerCase();
      var tool = { n: 'tool.num', o: 'tool.under', p: 'tool.prev', h: 'tool.hi', i: 'tool.hint', s: 'tool.swipe', f: 'focus.mark', g: 'guide' }[k];
      if (tool && !shown(tool)) return;   // a key for something not on screen would only confuse
      if (k === 'n') setView('num', !V.num);
      else if (k === 'o') setView('under', !V.under);
      else if (k === 'p') setView('prev', !V.prev);
      else if (k === 'h') setView('hi', !V.hi);
      else if (k === 'i') giveHint();
      else if (k === '0') fitView(true);
      else if (k === 'g') { if ($('guide').hidden) openGuide(); else closeGuide(); }
      else if (e.key === '+' || e.key === '=') zoomStep(1.6);
      else if (e.key === '-' || e.key === '_') zoomStep(1 / 1.6);
      else if (k === 's') setView('swipe', !V.swipe);
      else if (k === 'f') focusStart();
      else if (e.key === 'ArrowRight' || e.key === ']') selectColor((P.sel + 1) % P.k);
      else if (e.key === 'ArrowLeft' || e.key === '[') selectColor((P.sel + P.k - 1) % P.k);
      else return;
      e.preventDefault();
    });
  }
  function toggleFull() {
    var b = document.body;
    if (b.classList.contains('tabbed') || (!kit && matchMedia('(max-width: 760px), (max-height: 500px) and (orientation: landscape)').matches)) { b.classList.toggle('pnx-full'); V.full = b.classList.contains('pnx-full'); saveView(); }
    else if (kit) b.classList.toggle('sk-clean');
    else b.classList.toggle('pnx-full');
    syncTools(); setTimeout(resize, 30);
  }
  function resetAll() {
    V = Object.assign({}, DEFV, { confirm: V.confirm }); saveView(); viewToControls();
    settingsToControls(DEF);
    if (P) applySettings(); else { S = Object.assign({}, DEF); lsTry('settings', S); }
    requestDraw();
  }

  /* ---------------- loading pictures ---------------- */
  function loadFile(file) {
    if (!/^image\//.test(file.type) && !/\.(png|jpe?g|gif|webp|bmp|heic|heif|avif)$/i.test(file.name)) return toast('That is not a picture');
    var url = URL.createObjectURL(file), img = new Image();
    showBusy('Opening the picture');
    img.onload = function () { URL.revokeObjectURL(url); newPuzzle(img, (file.name || 'Picture').replace(/\.[^.]+$/, '')); };
    img.onerror = function () { URL.revokeObjectURL(url); hideBusy(); toast('This picture could not be opened here'); };
    img.src = url;
  }
  function loadSample() {
    var c = makeCanvas(900, 600), g = c.getContext('2d');
    var gr = g.createLinearGradient(0, 0, 0, 380); gr.addColorStop(0, '#5aa7e0'); gr.addColorStop(1, '#f6d6a8'); g.fillStyle = gr; g.fillRect(0, 0, 900, 600);
    g.fillStyle = '#ffd84a'; g.beginPath(); g.arc(700, 120, 60, 0, 7); g.fill();
    g.fillStyle = '#ffffff'; [[180, 110, 50], [230, 100, 60], [280, 115, 45], [520, 70, 35], [560, 62, 42]].forEach(function (a) { g.beginPath(); g.arc(a[0], a[1], a[2], 0, 7); g.fill(); });
    g.fillStyle = '#7c8fa8'; g.beginPath(); g.moveTo(0, 360); g.lineTo(180, 200); g.lineTo(330, 330); g.lineTo(470, 220); g.lineTo(650, 360); g.lineTo(780, 250); g.lineTo(900, 340); g.lineTo(900, 600); g.lineTo(0, 600); g.fill();
    g.fillStyle = '#5c9e45'; g.beginPath(); g.moveTo(0, 430); g.quadraticCurveTo(300, 340, 900, 430); g.lineTo(900, 600); g.lineTo(0, 600); g.fill();
    g.fillStyle = '#3e7a34'; g.beginPath(); g.moveTo(0, 520); g.quadraticCurveTo(500, 430, 900, 520); g.lineTo(900, 600); g.lineTo(0, 600); g.fill();
    g.fillStyle = '#d9473b'; g.fillRect(380, 380, 150, 110); g.fillStyle = '#7a3b22'; g.beginPath(); g.moveTo(365, 385); g.lineTo(455, 315); g.lineTo(545, 385); g.fill();
    g.fillStyle = '#f7eacb'; g.fillRect(400, 410, 36, 36); g.fillRect(476, 410, 36, 36); g.fillStyle = '#5b3a29'; g.fillRect(440, 440, 30, 50);
    [[120, 470], [200, 450], [700, 455], [790, 480]].forEach(function (t) { g.fillStyle = '#6b4a2f'; g.fillRect(t[0] - 7, t[1], 14, 45); g.fillStyle = '#2f6b33'; g.beginPath(); g.arc(t[0], t[1] - 10, 38, 0, 7); g.fill(); g.fillStyle = '#4a8f3f'; g.beginPath(); g.arc(t[0] - 10, t[1] - 22, 20, 0, 7); g.fill(); });
    g.fillStyle = '#4fa3d1'; g.beginPath(); g.ellipse(640, 545, 140, 30, 0, 0, 7); g.fill();
    newPuzzle(c, 'Sample landscape');
  }
  function workingCanvas(img, size) {
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    var s = Math.min(2, size / Math.max(iw, ih)), w = Math.max(16, Math.round(iw * s)), h = Math.max(16, Math.round(ih * s));
    var c = makeCanvas(w, h), g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);   // transparent pictures paint on white
    g.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, w, h);
    return c;
  }
  function newPuzzle(img, name) {
    S = controlsToSettings(); lsTry('settings', S); pending = false; applyBtn.hidden = true;
    var src = workingCanvas(img, S.size);
    generate({ id: uid(), name: name, created: Date.now(), orig: img, src: src }, S, null);
  }

  /* ---------------- the pipeline ---------------- */
  function showBusy(t) { busy = true; $('busy').hidden = false; $('busyT').textContent = t || 'Working…'; $('busyS').textContent = ''; }
  function hideBusy() { busy = false; $('busy').hidden = true; }
  function applySettings(force) {
    clearTimeout(markPending.t);
    var s = controlsToSettings();
    if (!P) { S = s; lsTry('settings', S); pending = false; applyBtn.hidden = true; return; }
    if (!force && JSON.stringify(s) === JSON.stringify(S)) { pending = false; applyBtn.hidden = true; return; }
    if (!force && !P.focus && JSON.stringify(Object.assign({}, s, { focusColors: 0 })) === JSON.stringify(Object.assign({}, S, { focusColors: 0 }))) { S = s; lsTry('settings', S); pending = false; applyBtn.hidden = true; return; }
    if (P.nFilled > 0 && !window.confirm('Making the puzzle again clears the painting done so far (' + P.nFilled + ' regions). Go ahead?')) { settingsToControls(S); pending = false; applyBtn.hidden = true; return; }
    var resized = s.size !== P.settings.size;
    S = s; lsTry('settings', S); pending = false; applyBtn.hidden = true;
    var meta = { id: P.id, name: P.name, created: P.created, orig: P.orig, src: P.src, focus: P.focus || null };
    if (resized) {
      if (P.orig) meta.src = workingCanvas(P.orig, S.size);
      else if (P.src) { meta.src = workingCanvas(P.src, S.size); if (S.size > Math.max(P.src.width, P.src.height)) toast('Only the saved copy of the picture is here, so it is enlarged'); }
    }
    if (!meta.src) return toast('The picture of this puzzle was not saved, so it can’t be made again');
    generate(meta, S, P);
  }
  function generate(meta, s, prev) {
    if (busy && !$('busy').hidden && generate.running) return;
    generate.running = true;
    showBusy('Making the puzzle');
    var mode = s.palMode.indexOf('preset:') === 0 ? 'preset' : s.palMode;
    if (mode === 'locked' && !(prev && prev.res)) mode = 'image';
    var w = meta.src.width, h = meta.src.height;
    // focus areas are kept at the size they were painted: follow the picture to its new size
    if (meta.focus && (meta.focus.w !== w || meta.focus.h !== h)) meta.focus = resampleMask(meta.focus, w, h);
    var opts = { focus: meta.focus ? meta.focus.m : null, focusColors: s.focusColors || DEF.focusColors, smooth: s.smooth, colors: s.colors, minSize: s.minSize, thin: s.thin, seed: 1 + seedBump, mode: mode,
      lockedLab: mode === 'locked' ? prev.res.lab : null, preset: mode === 'preset' ? PRESETS[s.palMode.slice(7)] : null };
    var t0 = now();
    return frame().then(function () {
      var img = meta.src.getContext('2d').getImageData(0, 0, w, h);
      return PBN.run(img, opts, function (stage) { $('busyS').textContent = stage + '…'; return frame(); });
    }).then(function (res) {
      var colors = (mode === 'locked' && prev.colors.length === res.k) ? prev.colors.slice() : res.hex.slice();
      setup(meta, res, s, { colors: colors, base: res.hex.slice(), seed: opts.seed });
      hideBusy(); generate.running = false;
      $('regionInfo').textContent = res.count + ' regions, ' + res.k + ' colors, made in ' + ((now() - t0) / 1000).toFixed(1) + ' s.';
      saveHeavy().then(function () { saveState(true); });
      toast(res.count + ' regions · ' + res.k + ' colors');
    }).catch(function (e) {
      console.error(e); hideBusy(); generate.running = false; toast('Could not make the puzzle: ' + (e && e.message || e));
    });
  }

  /* ---------------- puzzle set-up + layers ---------------- */
  function setup(meta, res, settings, o) {
    P = {
      id: meta.id, name: meta.name, created: meta.created, orig: meta.orig || null, src: meta.src || null,
      w: res.w, h: res.h, res: res, k: res.k, settings: Object.assign({}, settings), seed: o.seed || 1,
      focus: meta.focus && meta.focus.w === res.w && meta.focus.h === res.h ? meta.focus : null,
      base: o.base, colors: o.colors, rgb: [], overrides: {}, origColor: Int32Array.from(res.regColor),
      filled: new Uint8Array(res.count), nFilled: 0, remain: new Int32Array(res.k), sel: 0, hintI: 0, wasDone: false
    };
    P.maxFont = Math.max(14, Math.max(P.w, P.h) * 0.045);
    PBN.fonts(res, P.maxFont);
    if (o.overrides) Object.keys(o.overrides).forEach(function (r) { r = +r; var c = o.overrides[r]; if (r < res.count && c >= 0 && c < res.k) { res.regColor[r] = c; P.overrides[r] = c; } });
    if (o.filled) for (var r = 0; r < res.count; r++) if (o.filled[r]) { P.filled[r] = 1; P.nFilled++; }
    PBN.fonts(res, P.maxFont);
    for (r = 0; r < res.count; r++) if (!P.filled[r]) P.remain[res.regColor[r]]++;
    P.rgb = P.colors.map(PBN.hex2rgb);
    P.sel = o.sel != null && o.sel < P.k ? o.sel : firstOpenColor(0);
    P.wasDone = P.nFilled === res.count;
    H = { undo: [], redo: [] }; anims = []; flash = null; hint = null;
    P.styleId = (o.style && STY.list.some(function (x) { return x.id === o.style; })) ? o.style : V.style;
    P.styleK = o.styleK != null ? o.styleK : V.styleK;
    P.style = null;
    buildLayers();
    settingsToControls(P.settings);
    $('welcome').hidden = true; $('done').hidden = true; $('topbar').hidden = false;
    renderBar(); renderPalList(); updateProgress(); syncTools(); focusInfo();
    fitView(false);
    lsTry('current', P.id);
  }
  function firstOpenColor(from) {
    for (var i = 0; i < P.k; i++) { var c = (from + i) % P.k; if (P.remain[c] > 0) return c; }
    return from % P.k;
  }
  function buildLayers() {
    var w = P.w, h = P.h, res = P.res;
    P.sc = (w * h <= 1300000) ? 2 : 1;      // 2x layers (anti-aliased outlines) unless the picture is very large
    var W = w * P.sc, Hh = h * P.sc;
    P.L2 = P.sc === 2 ? PBN.scale2x(res.labels, w, h) : res.labels;
    // outlines
    var m = PBN.edgeMask(P.L2, W, Hh), line = makeCanvas(W, Hh), lg = line.getContext('2d'), li = lg.createImageData(W, Hh), d = li.data;
    for (var p = 0; p < m.length; p++) if (m[p]) { d[p * 4] = 28; d[p * 4 + 1] = 28; d[p * 4 + 2] = 34; d[p * 4 + 3] = 255; }
    lg.putImageData(li, 0, 0); P.lineCv = line;
    buildSegments(W, Hh);
    // fills
    P.fillCv = makeCanvas(W, Hh); P.fillCtx = P.fillCv.getContext('2d'); P.fillImg = P.fillCtx.createImageData(W, Hh);
    P.prevCv = null; P.prevDirty = true;
    P.hlCv = makeCanvas(w, h);
    P.style = STY.make(P.styleId, P.L2, W, Hh, P.sc, P.seed || 1);
    $('sStyle').value = P.styleId; $('sStyleK').value = P.styleK; readouts();
    repaintFill(); buildHighlight();
  }
  // the same outlines as vector edges, in tiles, so close-up views draw thin crisp lines instead of magnified pixels
  var TILE = 32;
  function buildSegments(W, Hh) {
    var L = P.L2, sc = P.sc, tw = Math.ceil(P.w / TILE), th = Math.ceil(P.h / TILE), tiles = [];
    for (var i = 0; i < tw * th; i++) tiles.push([]);
    var tpx = TILE * sc;   // tile size in layer pixels
    function add(x0, y0, x1, y1) {
      var tx = Math.min(tw - 1, Math.floor(Math.min(x0, x1) / tpx)), ty = Math.min(th - 1, Math.floor(Math.min(y0, y1) / tpx));
      tiles[ty * tw + tx].push(x0 / sc, y0 / sc, x1 / sc, y1 / sc);
    }
    var x, y, start;
    for (y = 1; y < Hh; y++) {            // horizontal edges between row y-1 and row y
      start = -1;
      for (x = 0; x <= W; x++) {
        var e = x < W && L[(y - 1) * W + x] !== L[y * W + x];
        if (e && start < 0) start = x;
        if (start >= 0 && (!e || x % tpx === 0 && x > start)) { add(start, y, x, y); start = e ? x : -1; }
      }
    }
    for (x = 1; x < W; x++) {             // vertical edges between column x-1 and column x
      start = -1;
      for (y = 0; y <= Hh; y++) {
        var f = y < Hh && L[y * W + x - 1] !== L[y * W + x];
        if (f && start < 0) start = y;
        if (start >= 0 && (!f || y % tpx === 0 && y > start)) { add(x, start, x, y); start = f ? y : -1; }
      }
    }
    P.tiles = tiles.map(function (a) { return Float32Array.from(a); }); P.tw = tw; P.th = th;
  }
  function strokeEdges(s) {
    var r = cv.getBoundingClientRect();
    var x0 = Math.max(0, Math.floor((-view.tx / s) / TILE) - 1), y0 = Math.max(0, Math.floor((-view.ty / s) / TILE) - 1);
    var x1 = Math.min(P.tw - 1, Math.floor(((r.width - view.tx) / s) / TILE)), y1 = Math.min(P.th - 1, Math.floor(((r.height - view.ty) / s) / TILE));
    ctx.beginPath();
    for (var ty = y0; ty <= y1; ty++) for (var tx = x0; tx <= x1; tx++) {
      var a = P.tiles[ty * P.tw + tx];
      for (var i = 0; i < a.length; i += 4) { ctx.moveTo(a[i], a[i + 1]); ctx.lineTo(a[i + 2], a[i + 3]); }
    }
    ctx.lineWidth = 1.4 / s; ctx.lineCap = 'square'; ctx.strokeStyle = 'rgba(28,28,34,' + (V.prev ? V.line * 0.3 : V.line) + ')';
    ctx.stroke();
  }
  // one painted pixel: the color through the paint style (p is the pixel's index in the paint layer)
  var tmp3 = [0, 0, 0];
  function ink(d, o, p, c, F, k) {
    if (F === undefined) { F = P.style; k = P.styleK; }
    if (F && k > 0) { STY.shade(c, F.m[p], F.w[p], k, F.lumPaper, tmp3); d[o] = tmp3[0]; d[o + 1] = tmp3[1]; d[o + 2] = tmp3[2]; }
    else { d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; }
    d[o + 3] = 255;
  }
  function setStyle(id) {
    V.style = id; saveView();
    if ($('sStyle').value !== id) { $('sStyle').value = id; readouts(); }
    if (!P || P.styleId === id) return;
    finishAnims();
    showBusy('Mixing the paint'); $('busyS').textContent = (STY.list.filter(function (x) { return x.id === id; })[0] || {}).label || '';
    frame().then(function () {
      P.styleId = id; P.style = STY.make(id, P.L2, P.w * P.sc, P.h * P.sc, P.sc, P.seed || 1);
      repaintFill(); P.prevDirty = true; if (V.prev) ensurePreview();
      hideBusy(); requestDraw(); saveState(true);
    });
  }
  // every style side by side on the finished picture, to choose from
  function showStyleSheet() {
    var pop = $('styles'), grid = $('stylesGrid'); grid.innerHTML = ''; pop.hidden = false;
    var keep = { id: P.styleId, st: P.style }, tw = 240, th = Math.max(1, Math.round(tw * P.h / P.w)), list = STY.list.slice();
    (function next() {
      if (!list.length || pop.hidden) return;
      var so = list.shift(), b = document.createElement('button'); b.type = 'button'; b.className = 'pnx-stylecard' + (so.id === keep.id ? ' sel' : ''); b.dataset.id = so.id;
      var c = makeCanvas(tw, th); b.appendChild(c); var lab = document.createElement('span'); lab.textContent = so.label; b.appendChild(lab); grid.appendChild(b);
      setTimeout(function () {
        var F = so.id === keep.id ? keep.st : STY.make(so.id, P.L2, P.w * P.sc, P.h * P.sc, P.sc, P.seed || 1), k = Math.max(P.styleK, 0.6);
        // a close crop from the middle, every region painted, shows the texture at painting size
        var g = c.getContext('2d'), im = g.createImageData(tw, th), d = im.data, L = P.L2, Wl = P.w * P.sc, rc = P.res.regColor;
        var cw = Math.min(P.w, Math.max(120, P.w / 3)), ch = cw * P.h / P.w, cx = (P.w - cw) / 2, cy = (P.h - ch) / 2;
        for (var y = 0, o = 0; y < th; y++) {
          var ly = Math.min(P.h * P.sc - 1, Math.floor((cy + (y + 0.5) * ch / th) * P.sc));
          for (var x = 0; x < tw; x++, o += 4) { var p = ly * Wl + Math.min(Wl - 1, Math.floor((cx + (x + 0.5) * cw / tw) * P.sc)); ink(d, o, p, P.rgb[rc[L[p]]], F, k); }
        }
        g.putImageData(im, 0, 0); g.imageSmoothingEnabled = true;
        g.globalAlpha = 0.5; g.drawImage(P.lineCv, cx * P.sc, cy * P.sc, cw * P.sc, ch * P.sc, 0, 0, tw, th); g.globalAlpha = 1;
        next();
      }, 16);
    })();
  }
  function repaintFill() {
    var L = P.L2, d = P.fillImg.data, rc = P.res.regColor, f = P.filled, rgb = P.rgb;
    for (var p = 0, o = 0; p < L.length; p++, o += 4) {
      var r = L[p];
      if (f[r]) ink(d, o, p, rgb[rc[r]]); else d[o + 3] = 0;
    }
    P.fillCtx.putImageData(P.fillImg, 0, 0);
    blendSetup();
  }

  /* blending in focus areas: painted shades melt into their painted neighbours, like blending wet paint, so a face reads
     as soft shading instead of flat steps. Strong edges (glasses, eyes, the mouth) stay. It is a layer drawn above the
     outlines, so the line between two painted shades goes too; it never touches unpainted regions. */
  function blendParams() {
    var k = V.blend, sc = P.sc, sigS = (1 + 4 * k) * sc;
    return { k: k, R: Math.ceil(sigS * 1.6), sigS: sigS, sigR: 10 + 16 * k, it: 2 };
  }
  function blendSetup() {
    P.blendCv = null; P.prevBlendCv = null;
    if (!P.focus || !(V.blend > 0)) return;
    var W = P.w * P.sc, Hh = P.h * P.sc, m = P.focus.m, w = P.w, h = P.h, x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (m[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return;
    P.blendSoft = PBN.feather(m, w, h, 3);
    P.blendBox = [x0 * P.sc, y0 * P.sc, (x1 + 1) * P.sc - 1, (y1 + 1) * P.sc - 1];
    P.blendCv = makeCanvas(W, Hh); P.blendCtx = P.blendCv.getContext('2d'); P.blendImg = P.blendCtx.createImageData(W, Hh);
    blendRect(P.fillImg.data, P.blendImg, P.blendBox[0], P.blendBox[1], P.blendBox[2], P.blendBox[3]);
    P.blendCtx.putImageData(P.blendImg, 0, 0);
  }
  // blend the painted pixels of layer rect x0..x1, y0..y1 (and everything its change reaches) from src into dst
  function blendRect(src, dst, x0, y0, x1, y1) {
    var b = P.blendBox, sc = P.sc, W = P.w * sc, Hh = P.h * sc, pr = blendParams(), M = pr.R * pr.it + 1;
    var ox0 = Math.max(b[0], x0 - M), oy0 = Math.max(b[1], y0 - M), ox1 = Math.min(b[2], x1 + M), oy1 = Math.min(b[3], y1 + M);
    if (ox0 > ox1 || oy0 > oy1) return null;
    var ex0 = Math.max(0, ox0 - M), ey0 = Math.max(0, oy0 - M), ex1 = Math.min(W - 1, ox1 + M), ey1 = Math.min(Hh - 1, oy1 + M);
    var ew = ex1 - ex0 + 1, eh = ey1 - ey0 + 1, n = ew * eh, fm = P.focus.m, w = P.w;
    var A = new Float32Array(n * 3), B = new Float32Array(n * 3), ok = new Uint8Array(n);
    for (var y = 0; y < eh; y++) for (var x = 0; x < ew; x++) {
      var gx = x + ex0, gy = y + ey0, o = (gy * W + gx) * 4, i = y * ew + x;
      if (src[o + 3] && fm[((gy / sc) | 0) * w + ((gx / sc) | 0)]) { ok[i] = 1; A[i * 3] = src[o]; A[i * 3 + 1] = src[o + 1]; A[i * 3 + 2] = src[o + 2]; }
    }
    var R = pr.R, ws = new Float32Array(2 * R + 1), inv = 1 / (2 * pr.sigR * pr.sigR * 3);
    for (var t = -R; t <= R; t++) ws[t + R] = Math.exp(-(t * t) / (2 * pr.sigS * pr.sigS));
    function pass(S, D, dx, dy) {   // one direction of an edge-aware (bilateral) blur among painted focus pixels
      for (var y = 0; y < eh; y++) for (var x = 0; x < ew; x++) {
        var i = y * ew + x; if (!ok[i]) continue;
        var r0 = S[i * 3], g0 = S[i * 3 + 1], b0 = S[i * 3 + 2], sr = 0, sg = 0, sb = 0, sw = 0;
        for (var t = -R; t <= R; t++) {
          var xx = x + t * dx, yy = y + t * dy; if (xx < 0 || yy < 0 || xx >= ew || yy >= eh) continue;
          var j = yy * ew + xx; if (!ok[j]) continue;
          var dr = S[j * 3] - r0, dg = S[j * 3 + 1] - g0, db = S[j * 3 + 2] - b0, wt = ws[t + R] * Math.exp(-(dr * dr + dg * dg + db * db) * inv);
          sr += S[j * 3] * wt; sg += S[j * 3 + 1] * wt; sb += S[j * 3 + 2] * wt; sw += wt;
        }
        D[i * 3] = sr / sw; D[i * 3 + 1] = sg / sw; D[i * 3 + 2] = sb / sw;
      }
    }
    for (var it = 0; it < pr.it; it++) { pass(A, B, 1, 0); pass(B, A, 0, 1); }
    var d = dst.data, soft = P.blendSoft;
    for (y = oy0; y <= oy1; y++) for (x = ox0; x <= ox1; x++) {
      var o2 = (y * W + x) * 4, i2 = (y - ey0) * ew + (x - ex0);
      if (!ok[i2]) { d[o2 + 3] = 0; continue; }
      d[o2] = A[i2 * 3]; d[o2 + 1] = A[i2 * 3 + 1]; d[o2 + 2] = A[i2 * 3 + 2];
      d[o2 + 3] = Math.round(255 * Math.min(1, soft[((y / sc) | 0) * w + ((x / sc) | 0)] * 1.15));
    }
    return [ox0, oy0, ox1, oy1];
  }
  // the 2x box around a region (Scale2x can reach one pixel past the region's own box)
  function box2(r) {
    var b = P.res.bbox, sc = P.sc, W = P.w * sc, Hh = P.h * sc;
    var x0 = Math.max(0, (b[r * 4] - 1) * sc), y0 = Math.max(0, (b[r * 4 + 1] - 1) * sc);
    var x1 = Math.min(W - 1, (b[r * 4 + 2] + 2) * sc - 1), y1 = Math.min(Hh - 1, (b[r * 4 + 3] + 2) * sc - 1);
    return { x0: x0, y0: y0, x1: x1, y1: y1, W: W };
  }
  function paintRegion(r) {
    var bx = box2(r), L = P.L2, d = P.fillImg.data, on = P.filled[r], c = P.rgb[P.res.regColor[r]];
    for (var y = bx.y0; y <= bx.y1; y++) for (var x = bx.x0, p = y * bx.W + bx.x0; x <= bx.x1; x++, p++) {
      if (L[p] !== r) continue;
      var o = p * 4;
      if (on) ink(d, o, p, c); else d[o + 3] = 0;
    }
    P.fillCtx.putImageData(P.fillImg, 0, 0, bx.x0, bx.y0, bx.x1 - bx.x0 + 1, bx.y1 - bx.y0 + 1);
    if (P.blendCv) {
      var q = blendRect(P.fillImg.data, P.blendImg, bx.x0, bx.y0, bx.x1, bx.y1);
      if (q) P.blendCtx.putImageData(P.blendImg, 0, 0, q[0], q[1], q[2] - q[0] + 1, q[3] - q[1] + 1);
      P.prevDirty = true;
    }
  }
  // a small canvas of one region in one color (fill animation, wrong-tap flash)
  function regionSprite(r, rgb, styled) {
    var bx = box2(r), w = bx.x1 - bx.x0 + 1, h = bx.y1 - bx.y0 + 1, c = makeCanvas(w, h), g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data, L = P.L2;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var p = (y + bx.y0) * bx.W + x + bx.x0;
      if (L[p] !== r) continue;
      var o = (y * w + x) * 4;
      if (styled) ink(d, o, p, rgb); else { d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2]; d[o + 3] = 255; }
    }
    g.putImageData(im, 0, 0);
    return { cv: c, x: bx.x0 / P.sc, y: bx.y0 / P.sc, w: w / P.sc, h: h / P.sc };
  }
  function ensurePreview() {
    if (!P || (P.prevCv && !P.prevDirty)) return;
    var W = P.w * P.sc, Hh = P.h * P.sc;
    if (!P.prevCv) P.prevCv = makeCanvas(W, Hh);
    var g = P.prevCv.getContext('2d'), im = g.createImageData(W, Hh), d = im.data, L = P.L2, rc = P.res.regColor, rgb = P.rgb;
    for (var p = 0, o = 0; p < L.length; p++, o += 4) ink(d, o, p, rgb[rc[L[p]]]);
    g.putImageData(im, 0, 0); P.prevDirty = false;
    // the finished preview blends too
    P.prevBlendCv = null;
    if (P.blendCv) {
      var bc = makeCanvas(W, Hh), bg = bc.getContext('2d'), bi = bg.createImageData(W, Hh), b = P.blendBox;
      blendRect(d, bi, b[0], b[1], b[2], b[3]); bg.putImageData(bi, 0, 0); P.prevBlendCv = bc;
    }
  }
  function buildHighlight() {
    if (!P) return;
    var g = P.hlCv.getContext('2d');
    g.clearRect(0, 0, P.w, P.h);
    if (!V.hi) return requestDraw();
    var im = g.createImageData(P.w, P.h), d = im.data, res = P.res;
    for (var r = 0; r < res.count; r++) {
      if (P.filled[r] || res.regColor[r] !== P.sel) continue;
      for (var i = res.offsets[r]; i < res.offsets[r + 1]; i++) { var o = res.pixels[i] * 4; d[o] = 255; d[o + 1] = 170; d[o + 2] = 0; d[o + 3] = 255; }
    }
    g.putImageData(im, 0, 0); requestDraw();
  }

  /* ---------------- palette bar + palette editor ---------------- */
  function renderBar() {
    var bar = $('pbar'); bar.innerHTML = '';
    for (var i = 0; i < P.k; i++) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'pnx-sw'; b.dataset.i = i; b.setAttribute('role', 'option');
      b.innerHTML = '<b>' + (i + 1) + '</b><small></small>';
      bar.appendChild(b);
    }
    $('pbarWrap').hidden = false; $('pbar').scrollLeft = 0;
    updateBar(true); requestAnimationFrame(barEdges);
  }
  function updateBar(colorsToo) {
    var bs = $('pbar').children;
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      if (colorsToo) { b.style.background = P.colors[i]; b.style.color = inkFor(P.colors[i]); }
      b.classList.toggle('sel', i === P.sel); b.classList.toggle('done', P.remain[i] === 0);
      b.setAttribute('aria-selected', i === P.sel);
      b.querySelector('small').textContent = P.remain[i] ? P.remain[i] : '';
      b.title = 'Color ' + (i + 1) + ' · ' + (P.remain[i] ? P.remain[i] + ' left' : 'done') + ' · hold or right-click to change it';
    }
  }
  $('pbar').addEventListener('click', function (e) { var b = e.target.closest('.pnx-sw'); if (swHold.fired) { swHold.fired = false; return; } if (b && P && !barDrag.moved) selectColor(+b.dataset.i); });
  // hold a color in the bar (or right-click it) to change it
  var swHold = { t: 0, x: 0, y: 0, fired: false };
  $('pbar').addEventListener('pointerdown', function (e) {
    var b = e.target.closest('.pnx-sw'); clearTimeout(swHold.t); swHold.fired = false;
    if (!b || !P || (e.pointerType === 'mouse' && e.button !== 0)) return;
    swHold.x = e.clientX; swHold.y = e.clientY;
    swHold.t = setTimeout(function () { swHold.fired = true; barDrag.id = null; openSwCol(+b.dataset.i); if (navigator.vibrate) try { navigator.vibrate(15); } catch (er) {} }, 500);
  });
  $('pbar').addEventListener('pointermove', function (e) { if (Math.hypot(e.clientX - swHold.x, e.clientY - swHold.y) > 8) clearTimeout(swHold.t); });
  ['pointerup', 'pointercancel', 'pointerleave', 'scroll'].forEach(function (ev) { $('pbar').addEventListener(ev, function () { clearTimeout(swHold.t); }); });
  $('pbar').addEventListener('contextmenu', function (e) { var b = e.target.closest('.pnx-sw'); if (!b || !P) return; e.preventDefault(); clearTimeout(swHold.t); if ($('swcol').hidden) openSwCol(+b.dataset.i); });
  function openSwCol(i) {
    var grid = $('swcolGrid'); $('swcol')._i = i; grid.innerHTML = '';
    $('swcolT').textContent = 'Change color ' + (i + 1);
    PRESETS.classic.forEach(function (hex) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'pnx-sw'; b.dataset.hex = hex; b.style.background = hex; b.setAttribute('aria-label', hex); grid.appendChild(b);
    });
    syncSwCol(); $('swcol').hidden = false;
  }
  function syncSwCol() { var i = $('swcol')._i; $('swcolNow').style.background = P.colors[i]; $('swcolIn').value = P.colors[i]; $('swcolReset').hidden = P.colors[i] === P.base[i]; }
  function closeSwCol() { $('swcol').hidden = true; }
  function setSwatch(hex) { P.colors[$('swcol')._i] = hex; colorsSoon(); syncSwCol(); }
  $('swcolGrid').addEventListener('click', function (e) { var b = e.target.closest('.pnx-sw'); if (!b || !P) return; setSwatch(b.dataset.hex); renderPalList(); closeSwCol(); });
  $('swcolIn').addEventListener('input', function () { if (P) setSwatch(this.value); });
  $('swcolIn').addEventListener('change', function () { if (P) renderPalList(); });
  $('swcolReset').addEventListener('click', function () { if (!P) return; setSwatch(P.base[$('swcol')._i]); renderPalList(); closeSwCol(); });
  $('swcolX').addEventListener('click', closeSwCol);
  $('swcol').addEventListener('pointerdown', function (e) { if (e.target === $('swcol')) closeSwCol(); });
  // the palette bar scrolls sideways: mouse wheel, mouse drag, the ‹ › buttons, touch swipe (native)
  var pbar = $('pbar'), barDrag = { id: null, moved: false };
  function barEdges() {
    var max = pbar.scrollWidth - pbar.clientWidth, l = max > 1 && pbar.scrollLeft > 1, r = max > 1 && pbar.scrollLeft < max - 1;
    $('pbarWrap').classList.toggle('more-l', l); $('pbarWrap').classList.toggle('more-r', r);
    $('pbarL').hidden = !l; $('pbarR').hidden = !r;
  }
  pbar.addEventListener('scroll', barEdges, { passive: true });
  addEventListener('resize', barEdges);
  pbar.addEventListener('wheel', function (e) {
    if (pbar.scrollWidth <= pbar.clientWidth) return;
    var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (e.deltaMode === 1) d *= 32;
    e.preventDefault(); e.stopPropagation();
    pbar.scrollLeft += d;
  }, { passive: false });
  pbar.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    barDrag = { id: e.pointerId, x0: e.clientX, s0: pbar.scrollLeft, moved: false };
  });
  pbar.addEventListener('pointermove', function (e) {
    if (barDrag.id !== e.pointerId) return;
    var dx = e.clientX - barDrag.x0;
    if (!barDrag.moved && Math.abs(dx) > 5) { barDrag.moved = true; pbar.classList.add('dragging'); try { pbar.setPointerCapture(e.pointerId); } catch (er) {} }
    if (barDrag.moved) pbar.scrollLeft = barDrag.s0 - dx;
  });
  function barUp(e) {
    if (barDrag.id !== e.pointerId) return;
    barDrag.id = null; pbar.classList.remove('dragging');
    if (barDrag.moved) setTimeout(function () { barDrag.moved = false; }, 0);   // the click that ends a drag selects nothing
  }
  pbar.addEventListener('pointerup', barUp); pbar.addEventListener('pointercancel', barUp);
  function barPage(dir) { pbar.scrollBy({ left: dir * Math.max(120, pbar.clientWidth * 0.8), behavior: 'smooth' }); }
  $('pbarL').addEventListener('click', function () { barPage(-1); });
  $('pbarR').addEventListener('click', function () { barPage(1); });
  function selectColor(i) {
    if (!P) return;
    P.sel = i; updateBar(false); buildHighlight(); hint = null;
    var b = $('pbar').children[i]; if (b && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    saveStateSoon();
  }
  function renderPalList() {
    var list = $('palList'); list.innerHTML = '';
    if (!P) return;
    var counts = new Int32Array(P.k); for (var r = 0; r < P.res.count; r++) counts[P.res.regColor[r]]++;
    for (var i = 0; i < P.k; i++) {
      var it = document.createElement('label');
      it.className = 'pnx-pi' + (P.colors[i] !== P.base[i] ? ' edited' : '');
      it.title = 'Tap to choose a new color for number ' + (i + 1);
      it.innerHTML = '<span class="pnx-sw" style="background:' + P.colors[i] + ';color:' + inkFor(P.colors[i]) + '">' + (i + 1) + '</span>' +
        '<span class="pnx-meta"><b>' + P.colors[i] + '</b><span>' + counts[i] + ' region' + (counts[i] === 1 ? '' : 's') + '</span></span>' +
        '<input type="color" data-sk="keep" value="' + P.colors[i] + '" data-i="' + i + '" aria-label="Color ' + (i + 1) + '">';
      list.appendChild(it);
    }
  }
  $('palList').addEventListener('input', function (e) {
    var inp = e.target; if (!inp.matches('input[type=color]') || !P) return;
    var i = +inp.dataset.i; P.colors[i] = inp.value;
    var it = inp.closest('.pnx-pi'), sw = it.querySelector('.pnx-sw');
    sw.style.background = inp.value; sw.style.color = inkFor(inp.value); it.querySelector('b').textContent = inp.value;
    it.classList.toggle('edited', P.colors[i] !== P.base[i]);
    colorsSoon();
  });
  $('palList').addEventListener('change', function (e) { if (e.target.matches('input[type=color]')) saveState(); });
  var colT = 0;
  function colorsSoon() { if (colT) return; colT = requestAnimationFrame(function () { colT = 0; afterColors(); }); }
  function afterColors() {
    P.rgb = P.colors.map(PBN.hex2rgb); repaintFill(); P.prevDirty = true; if (V.prev) ensurePreview();
    updateBar(true); requestDraw(); saveStateSoon();
  }

  /* ---------------- painting ---------------- */
  function regionAt(ix, iy) {
    if (!P || ix < 0 || iy < 0 || ix >= P.w || iy >= P.h) return -1;
    return P.res.labels[Math.floor(iy) * P.w + Math.floor(ix)];
  }
  function tap(ix, iy) {
    var r = regionAt(ix, iy);
    if (r < 0) return;
    if (V.prev) { toast('Finished preview is on: turn it off to paint'); return; }
    if (P.filled[r]) return;
    if (P.res.regColor[r] !== P.sel) { wrong(r); return; }
    setFilled(r, true, { x: ix, y: iy });
    H.undo.push({ t: 'fill', r: r }); H.redo = []; syncTools();
  }
  function wrong(r) {
    flash = { r: r, t0: now(), sp: regionSprite(r, [230, 40, 40]) };
    var b = $('pbar').children[P.sel];
    if (b) { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); }
    if (navigator.vibrate) try { navigator.vibrate(25); } catch (e) {}
    requestDraw();
  }
  function setFilled(r, on, at) {
    if (!!P.filled[r] === on) return;
    P.filled[r] = on ? 1 : 0; P.nFilled += on ? 1 : -1;
    var c = P.res.regColor[r]; P.remain[c] += on ? -1 : 1;
    if (on && at && V.anim) {
      var sp = regionSprite(r, P.rgb[c], true), dx = Math.max(at.x - sp.x, sp.x + sp.w - at.x), dy = Math.max(at.y - sp.y, sp.y + sp.h - at.y);
      anims.push({ r: r, sp: sp, x: at.x, y: at.y, R: Math.sqrt(dx * dx + dy * dy) + 1, t0: now(), dur: 340 });
    } else paintRegion(r);
    if (V.hi) buildHighlight();
    if (hint && hint.r === r) hint = null;
    updateBar(false); updateProgress(); requestDraw(); saveStateSoon();
    if (on && P.remain[c] === 0 && P.nFilled < P.res.count) { toast('All the ' + (c + 1) + 's are done'); selectColor(firstOpenColor(c + 1)); }
    if (on && P.nFilled === P.res.count && !P.wasDone) { P.wasDone = true; setTimeout(celebrate, 380); }
    if (!on) P.wasDone = false;
  }
  function finishAnims() { anims.forEach(function (a) { paintRegion(a.r); }); anims = []; }
  function setRegionNumber(r, c, record) {
    var old = P.res.regColor[r]; if (old === c) return;
    if (record) { H.undo.push({ t: 'num', r: r, from: old, to: c }); H.redo = []; }
    if (!P.filled[r]) { P.remain[old]--; P.remain[c]++; }
    P.res.regColor[r] = c;
    if (c === P.origColor[r]) delete P.overrides[r]; else P.overrides[r] = c;
    P.res.font[r] = Math.min(P.maxFont, PBN.labelFont(P.res.poleR[r], String(c + 1).length));
    if (P.filled[r]) paintRegion(r);
    P.prevDirty = true; if (V.prev) ensurePreview();
    buildHighlight(); updateBar(false); renderPalList(); updateProgress(); syncTools(); requestDraw(); saveStateSoon();
  }
  function undo() {
    if (FM.on) return focusUndo();
    if (!P || !H.undo.length) return;
    finishAnims();
    var a = H.undo.pop(); H.redo.push(a);
    if (a.t === 'fill') setFilled(a.r, false);
    else if (a.t === 'multi') a.list.forEach(function (r) { setFilled(r, false); });
    else setRegionNumber(a.r, a.from, false);
    syncTools();
  }
  function redo() {
    if (!P || !H.redo.length) return;
    finishAnims();
    var a = H.redo.pop(); H.undo.push(a);
    if (a.t === 'fill') setFilled(a.r, true);
    else if (a.t === 'multi') a.list.forEach(function (r) { setFilled(r, true); });
    else setRegionNumber(a.r, a.to, false);
    syncTools();
  }
  function updateProgress() {
    var n = P.res.count, f = P.nFilled, pct = n ? Math.floor(f / n * 100) : 0;
    if (f === n) pct = 100;
    $('progPct').textContent = pct + '%'; $('progN').textContent = f + ' / ' + n;
  }
  function giveHint() {
    if (!P) return;
    if (V.prev) setView('prev', false);
    if (P.nFilled === P.res.count) return toast('Nothing left: it’s all painted');
    if (!P.remain[P.sel]) selectColor(firstOpenColor(P.sel + 1));   // this color is done: go on to one that isn't
    var list = [];
    for (var r = 0; r < P.res.count; r++) if (!P.filled[r] && P.res.regColor[r] === P.sel) list.push(r);
    if (!list.length) { toast('No ' + (P.sel + 1) + 's left'); return; }
    list.sort(function (a, b) { return P.res.sizes[b] - P.res.sizes[a]; });
    var r0 = list[P.hintI++ % list.length];
    hint = { r: r0, t0: now(), sp: regionSprite(r0, [255, 170, 0]) };
    view.fitted = false;
    // bring it into view, close enough to read its number
    var rect = viewRect(), px = P.res.poleX[r0], py = P.res.poleY[r0];
    var needS = Math.max(view.s, Math.min(maxScale(), 16 / Math.max(0.5, P.res.font[r0] * V.lab)));
    var sx = px * view.s + view.tx, sy = py * view.s + view.ty;
    var inView = sx > rect.x0 + 20 && sx < rect.x1 - 20 && sy > rect.y0 + 20 && sy < rect.y1 - 20;
    if (!inView || needS > view.s * 1.01) {
      var cx = (rect.x0 + rect.x1) / 2, cy = (rect.y0 + rect.y1) / 2;
      animateView(needS, cx - px * needS, cy - py * needS);
    }
    requestDraw();
  }

  /* ---------------- region number pop-up (long-press / right-click) ---------------- */
  function openRecolor(r) {
    if (r < 0) return;
    var pop = $('recolor'), grid = $('recolorGrid'); pop._r = r; grid.innerHTML = '';
    $('recolorT').textContent = 'Region ' + (P.res.regColor[r] + 1) + ': give it another number';
    for (var i = 0; i < P.k; i++) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'pnx-sw' + (i === P.res.regColor[r] ? ' sel' : ''); b.dataset.i = i;
      b.style.background = P.colors[i]; b.style.color = inkFor(P.colors[i]);
      b.innerHTML = '<b>' + (i + 1) + '</b>';
      grid.appendChild(b);
    }
    $('recolorReset').hidden = P.res.regColor[r] === P.origColor[r];
    pop.hidden = false;
  }
  $('recolorGrid').addEventListener('click', function (e) {
    var b = e.target.closest('.pnx-sw'); if (!b) return;
    setRegionNumber($('recolor')._r, +b.dataset.i, true); closeRecolor();
  });
  function closeRecolor() { $('recolor').hidden = true; }

  /* ---------------- view: size, fit, pan, zoom ---------------- */
  function resize() {
    var r = cv.getBoundingClientRect(); dpr = Math.min(3, window.devicePixelRatio || 1);
    var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    if (P) { if (view.fitted) fitView(false); else clampView(); }
    requestDraw();
  }
  function viewRect() {   // the part of the view not covered by the top tools and the palette bar (CSS px)
    var r = cv.getBoundingClientRect(), top = 52, bar = FM.on ? $('focusBar') : $('pbarWrap'), bot = bar.offsetHeight ? bar.offsetHeight + 12 : 8;
    if (FM.on) top = 8;
    if (r.height < 260) { top = 46; }
    return { x0: 6, y0: top, x1: r.width - 6, y1: Math.max(top + 40, r.height - bot), w: r.width, h: r.height };
  }
  function fitScale() { var v = viewRect(); return Math.max(0.01, Math.min((v.x1 - v.x0) / P.w, (v.y1 - v.y0) / P.h)); }
  function maxScale() { return Math.max(fitScale() * 4, 32); }
  function fitView(animate) {
    if (!P) return;
    var v = viewRect(), s = fitScale(), tx = (v.x0 + v.x1) / 2 - P.w * s / 2, ty = (v.y0 + v.y1) / 2 - P.h * s / 2;
    if (animate) animateView(s, tx, ty); else { view.s = s; view.tx = tx; view.ty = ty; }
    view.fitted = true; requestDraw();
  }
  function clampView() {   // keep at least 60 px of the picture on screen
    var r = viewRect(), m = 60;
    view.s = clamp(view.s, fitScale() * 0.5, maxScale());
    var w = P.w * view.s, h = P.h * view.s;
    view.tx = clamp(view.tx, Math.min(m, r.w / 2) - w, r.w - Math.min(m, r.w / 2));
    view.ty = clamp(view.ty, Math.min(m, r.h / 2) - h, r.h - Math.min(m, r.h / 2));
  }
  function zoomAt(sx, sy, f) {
    var s1 = clamp(view.s * f, fitScale() * 0.5, maxScale()); f = s1 / view.s;
    view.tx = sx - (sx - view.tx) * f; view.ty = sy - (sy - view.ty) * f; view.s = s1; view.fitted = false; clampView(); requestDraw();
  }
  function zoomStep(f) {
    if (!P) return;
    var v = viewRect(), cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2;
    var s1 = clamp(view.s * f, fitScale() * 0.5, maxScale()), k = s1 / view.s;
    viewAnim = null;
    var tx = cx - (cx - view.tx) * k, ty = cy - (cy - view.ty) * k, keep = { s: view.s, tx: view.tx, ty: view.ty };
    view.s = s1; view.tx = tx; view.ty = ty; clampView();   // where it should land, kept inside the limits
    var to = { s: view.s, tx: view.tx, ty: view.ty };
    view.s = keep.s; view.tx = keep.tx; view.ty = keep.ty; view.fitted = false;
    animateView(to.s, to.tx, to.ty);
  }
  function animateView(s, tx, ty) {
    viewAnim = { s0: view.s, tx0: view.tx, ty0: view.ty, s1: s, tx1: tx, ty1: ty, t0: now(), dur: 360 };
    requestDraw();
  }
  function toImage(clientX, clientY) {
    var r = cv.getBoundingClientRect();
    return { x: (clientX - r.left - view.tx) / view.s, y: (clientY - r.top - view.ty) / view.s, sx: clientX - r.left, sy: clientY - r.top };
  }

  /* pointers: one finger / mouse drags, two fingers pinch + pan, a tap paints, a hold changes the region's number */
  var ptrs = new Map(), gest = null;
  function slop(e) { return e.pointerType === 'mouse' ? 4 : 10; }
  cv.addEventListener('pointerdown', function (e) {
    if (!P) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    viewAnim = null;
    if (FM.on && ptrs.size === 1 && !(e.pointerType === 'mouse' && e.shiftKey)) {
      gest = { mode: 'brush', id: e.pointerId, lx: e.clientX, ly: e.clientY, t0: now(), n: 0 };
      focusStrokeStart(); focusStamp(e.clientX, e.clientY, e.clientX, e.clientY); return;
    }
    if (FM.on && ptrs.size === 1) { gest = { mode: 'pan', x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, id: e.pointerId, slop: 0 }; return; }
    if (ptrs.size === 1) {
      gest = { mode: 'tap', x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, slop: slop(e), id: e.pointerId,
        swipe: V.swipe && !V.prev && !(e.pointerType === 'mouse' && e.shiftKey), col: P.sel, list: [] };
      if (shown('recolor')) gest.hold = setTimeout(function () {
        if (gest && gest.mode === 'tap') { gest.mode = 'held'; var q = toImage(gest.x0, gest.y0); openRecolor(regionAt(q.x, q.y)); if (navigator.vibrate) try { navigator.vibrate(15); } catch (er) {} }
      }, 520);
    } else if (ptrs.size === 2) {
      if (gest && gest.mode === 'brush') focusStrokeAbort();   // a second finger: it was the start of a pinch, not a stroke
      if (gest) { clearTimeout(gest.hold); endSwipe(); }
      var a = Array.from(ptrs.values()), r = cv.getBoundingClientRect();
      gest = { mode: 'pinch', d0: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1, mx: (a[0].x + a[1].x) / 2 - r.left, my: (a[0].y + a[1].y) / 2 - r.top, s0: view.s, tx0: view.tx, ty0: view.ty };
    }
  });
  cv.addEventListener('pointermove', function (e) {
    if (!ptrs.has(e.pointerId) || !gest) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gest.mode === 'pinch' && ptrs.size >= 2) {
      var a = Array.from(ptrs.values()), r = cv.getBoundingClientRect();
      var d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1, mx = (a[0].x + a[1].x) / 2 - r.left, my = (a[0].y + a[1].y) / 2 - r.top;
      var s1 = clamp(gest.s0 * d / gest.d0, fitScale() * 0.5, maxScale()), f = s1 / gest.s0;
      view.s = s1; view.tx = mx - (gest.mx - gest.tx0) * f; view.ty = my - (gest.my - gest.ty0) * f; view.fitted = false;
      clampView(); requestDraw(); return;
    }
    if (e.pointerId !== gest.id) return;
    if (gest.mode === 'brush') { focusStamp(gest.lx, gest.ly, e.clientX, e.clientY); gest.lx = e.clientX; gest.ly = e.clientY; gest.n++; return; }
    if (gest.mode === 'tap' && Math.hypot(e.clientX - gest.x0, e.clientY - gest.y0) > gest.slop) {
      clearTimeout(gest.hold);
      if (gest.swipe) { gest.mode = 'swipe'; gest.lx = gest.x0; gest.ly = gest.y0; }
      else { gest.mode = 'pan'; cv.classList.add('grab'); }
    }
    if (gest.mode === 'swipe') swipeTo(e.clientX, e.clientY);
    if (gest.mode === 'pan') {
      view.tx += e.clientX - gest.lx; view.ty += e.clientY - gest.ly; view.fitted = false; clampView(); requestDraw();
    }
    gest.lx = e.clientX; gest.ly = e.clientY;
  });
  // swipe to fill: every unpainted region of the color chosen when the swipe began, along the path
  function swipeTo(x1, y1) {
    var x0 = gest.lx, y0 = gest.ly, n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 3));
    for (var i = 1; i <= n; i++) {
      var q = toImage(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n), r = regionAt(q.x, q.y);
      if (r < 0 || P.filled[r] || P.res.regColor[r] !== gest.col) continue;
      setFilled(r, true, { x: q.x, y: q.y }); gest.list.push(r);
    }
  }
  function endSwipe() {
    if (gest && gest.list && gest.list.length) { H.undo.push({ t: 'multi', list: gest.list }); H.redo = []; gest.list = []; syncTools(); }
  }
  function endPtr(e) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    cv.classList.remove('grab');
    if (!gest) return;
    clearTimeout(gest.hold);
    if (gest.mode === 'pinch') {
      if (ptrs.size === 1) { var rest = Array.from(ptrs.entries())[0]; gest = { mode: 'pan', x0: rest[1].x, y0: rest[1].y, lx: rest[1].x, ly: rest[1].y, id: rest[0], slop: 0 }; }
      else if (!ptrs.size) gest = null;
      return;
    }
    if (gest.mode === 'brush') { focusStrokeEnd(); gest = null; return; }
    if (gest.mode === 'tap' && e.type === 'pointerup' && e.pointerId === gest.id) { var q = toImage(e.clientX, e.clientY); tap(q.x, q.y); }
    if (gest.mode === 'swipe') endSwipe();
    if (!ptrs.size) gest = null;
  }
  cv.addEventListener('pointerup', endPtr);
  cv.addEventListener('pointercancel', endPtr);
  cv.addEventListener('lostpointercapture', function (e) { if (ptrs.has(e.pointerId)) endPtr(e); });
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); if (!P || FM.on || !shown('recolor')) return; var q = toImage(e.clientX, e.clientY); openRecolor(regionAt(q.x, q.y)); });
  cv.addEventListener('pointermove', function (e) { if (FM.on && e.pointerType === 'mouse') { var r = cv.getBoundingClientRect(); FM.hover = { x: e.clientX - r.left, y: e.clientY - r.top }; requestDraw(); } });
  cv.addEventListener('pointerleave', function () { if (FM.hover) { FM.hover = null; requestDraw(); } });
  cv.addEventListener('wheel', function (e) {
    if (!P) return;
    e.preventDefault(); viewAnim = null;
    var r = cv.getBoundingClientRect(), dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    if (e.shiftKey && !e.ctrlKey) { view.tx -= e.deltaX || dy; view.fitted = false; clampView(); requestDraw(); return; }   // Shift+wheel pans sideways
    zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018)));
  }, { passive: false });
  // drag and drop a picture anywhere on the view
  var viewer = $('viewer');
  viewer.addEventListener('dragover', function (e) { e.preventDefault(); $('drop').hidden = false; });
  viewer.addEventListener('dragleave', function (e) { if (e.target === viewer || !viewer.contains(e.relatedTarget)) $('drop').hidden = true; });
  viewer.addEventListener('drop', function (e) {
    e.preventDefault(); $('drop').hidden = true;
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) loadFile(f);
  });
  document.addEventListener('dragover', function (e) { e.preventDefault(); });
  document.addEventListener('drop', function (e) { e.preventDefault(); var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f && !viewer.contains(e.target)) loadFile(f); });

  /* ---------------- focus areas: paint over faces (or anything) that should get smooth, natural shading ---------------- */
  var FM = { on: false };
  function resampleMask(f, w, h) {
    var m = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) { var sy = Math.min(f.h - 1, Math.floor((y + 0.5) * f.h / h)) * f.w; for (var x = 0; x < w; x++) m[y * w + x] = f.m[sy + Math.min(f.w - 1, Math.floor((x + 0.5) * f.w / w))]; }
    return { w: w, h: h, m: m };
  }
  function maskShare(m) { var c = 0; for (var i = 0; i < m.length; i++) c += m[i]; return c / m.length; }
  function focusInfo() {
    var el = $('focusInfo'); if (!el) return;
    el.textContent = !P ? 'Load a picture first.' : P.focus ? 'Focus areas cover ' + Math.max(1, Math.round(maskShare(P.focus.m) * 100)) + '% of the picture.' : 'No focus areas yet.';
    $('bFocusClear').disabled = !(P && P.focus);
  }
  function focusStart() {
    if (!P) return toast('Load a picture first');
    if (FM.on) return;
    if (!P.src) return toast('The picture of this puzzle was not saved, so focus areas can’t be marked');
    var w = P.w, h = P.h, m = P.focus ? new Uint8Array(P.focus.m) : new Uint8Array(w * h);
    var ov = makeCanvas(w, h), og = ov.getContext('2d'), im = og.createImageData(w, h);
    FM = { on: true, erase: false, m: m, w: w, h: h, start: new Uint8Array(m), cv: ov, g: og, im: im, undo: [], hover: null };
    for (var p = 0; p < m.length; p++) if (m[p]) tint(im.data, p * 4, 1);
    og.putImageData(im, 0, 0);
    finishAnims(); closeRecolor();
    document.body.classList.add('pnx-focusing'); $('focusBar').hidden = false;
    focusTool(false); syncFocusBar();
    if (view.fitted) fitView(false); else clampView();   // room for the brush bar
    requestDraw();
    toast('Paint over faces or anything that should look smooth · two fingers (or Shift+drag) move');
  }
  function tint(d, o, on) { if (on) { d[o] = 255; d[o + 1] = 150; d[o + 2] = 30; d[o + 3] = 120; } else d[o + 3] = 0; }
  function focusTool(erase) { FM.erase = erase; $('fmBrush').classList.toggle('on', !erase); $('fmErase').classList.toggle('on', erase); requestDraw(); }
  function syncFocusBar() { $('fmUndo').disabled = !FM.undo.length; var any = false; for (var i = 0; i < FM.m.length; i++) if (FM.m[i]) { any = true; break; } $('fmClear').disabled = !any; }
  function focusStrokeStart() { FM.undo.push(new Uint8Array(FM.m)); if (FM.undo.length > 25) FM.undo.shift(); }
  function focusStrokeEnd() { syncFocusBar(); }
  function focusStrokeAbort() { var prev = FM.undo.pop(); if (prev) focusSetMask(prev); }
  function focusSetMask(m) {
    FM.m = m; var d = FM.im.data;
    for (var p = 0; p < m.length; p++) tint(d, p * 4, m[p]);
    FM.g.putImageData(FM.im, 0, 0); syncFocusBar(); requestDraw();
  }
  function focusUndo() { if (!FM.on) return; var prev = FM.undo.pop(); if (prev) focusSetMask(prev); }
  function focusClearAll() { if (!FM.on) return; focusStrokeStart(); focusSetMask(new Uint8Array(FM.m.length)); }
  // a round brush stamped along the drag; its size is in screen pixels, so it feels the same at any zoom
  function focusStamp(x0, y0, x1, y1) {
    var a = toImage(x0, y0), b = toImage(x1, y1), R = (+$('fmSize').value / 2) / view.s, R2 = R * R, w = FM.w, h = FM.h, m = FM.m, d = FM.im.data, v = FM.erase ? 0 : 1;
    var minx = Math.max(0, Math.floor(Math.min(a.x, b.x) - R)), maxx = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x) + R));
    var miny = Math.max(0, Math.floor(Math.min(a.y, b.y) - R)), maxy = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y) + R));
    if (minx > maxx || miny > maxy) return;
    var dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
    for (var y = miny; y <= maxy; y++) for (var x = minx; x <= maxx; x++) {
      var px = x + 0.5, py = y + 0.5, t = L2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / L2)) : 0;
      var ex = px - a.x - t * dx, ey = py - a.y - t * dy;
      if (ex * ex + ey * ey <= R2) { var p = y * w + x; if (m[p] !== v) { m[p] = v; tint(d, p * 4, v); } }
    }
    FM.g.putImageData(FM.im, 0, 0, minx, miny, maxx - minx + 1, maxy - miny + 1);
    requestDraw();
  }
  function drawFocus(s, w, h) {
    if (P.src) ctx.drawImage(P.src, 0, 0, w, h);
    ctx.globalAlpha = 0.18; ctx.drawImage(P.lineCv, 0, 0, w, h); ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false; ctx.drawImage(FM.cv, 0, 0, w, h);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (FM.hover) {
      var r = +$('fmSize').value / 2;
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.beginPath(); ctx.arc(FM.hover.x, FM.hover.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1; ctx.strokeStyle = FM.erase ? '#ffffff' : '#ff9a1e'; ctx.beginPath(); ctx.arc(FM.hover.x, FM.hover.y, r, 0, Math.PI * 2); ctx.stroke();
    }
  }
  function focusEnd() {
    FM = { on: false }; document.body.classList.remove('pnx-focusing'); $('focusBar').hidden = true;
    if (view.fitted) fitView(false); else clampView();
    requestDraw();
  }
  function focusCancel() { if (FM.on) { focusEnd(); toast('Focus areas not changed'); } }
  function focusDone() {
    if (!FM.on) return;
    var m = FM.m, same = true, any = false;
    for (var i = 0; i < m.length; i++) { if (m[i] !== FM.start[i]) same = false; if (m[i]) any = true; }
    var f = any ? { w: FM.w, h: FM.h, m: m } : null;
    focusEnd();
    if (same) return toast('Focus areas not changed');
    focusApply(f);
  }
  // make the puzzle again with these focus areas (null: none)
  function focusApply(f) {
    if (!P) return;
    if (!P.src) return toast('The picture of this puzzle was not saved, so it can’t be made again');
    if (P.nFilled > 0 && !window.confirm('Making the puzzle again with the focus areas clears the painting done so far (' + P.nFilled + ' regions). Go ahead?')) return;
    S = controlsToSettings(); lsTry('settings', S); pending = false; applyBtn.hidden = true;
    var meta = { id: P.id, name: P.name, created: P.created, orig: P.orig, src: P.src, focus: f };
    if (S.size !== P.settings.size && P.orig) meta.src = workingCanvas(P.orig, S.size);
    generate(meta, S, P);
  }

  /* ---------------- drawing ---------------- */
  var drawQ = 0;
  function requestDraw() { if (!drawQ) drawQ = requestAnimationFrame(draw); }
  function ease(t) { return 1 - Math.pow(1 - t, 3); }
  function draw() {
    drawQ = 0;
    var t = now(), more = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    if (!P) return;
    var zoomed = (viewAnim ? viewAnim.s1 : view.s) > fitScale() * 1.03;   // Simple shows "Whole picture" only when it's useful
    if ($('tFit').classList.contains('zoomed') !== zoomed) $('tFit').classList.toggle('zoomed', zoomed);
    if (viewAnim) {
      var k = Math.min(1, (t - viewAnim.t0) / viewAnim.dur), e = ease(k);
      view.s = viewAnim.s0 + (viewAnim.s1 - viewAnim.s0) * e; view.tx = viewAnim.tx0 + (viewAnim.tx1 - viewAnim.tx0) * e; view.ty = viewAnim.ty0 + (viewAnim.ty1 - viewAnim.ty0) * e;
      if (k >= 1) viewAnim = null; else more = true;
    }
    var s = view.s, w = P.w, h = P.h;
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * view.tx, dpr * view.ty);
    var close = s * P.sc >= 5;   // past ~2.5x: crisp fills (no smoothing) and thin vector outlines
    ctx.imageSmoothingEnabled = !close; if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 12 / s * dpr; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    if (FM.on) { drawFocus(s, w, h); if (more) requestDraw(); return; }
    if (V.under && P.src && !V.prev) { ctx.globalAlpha = V.underA; ctx.drawImage(P.src, 0, 0, w, h); ctx.globalAlpha = 1; }
    if (V.prev) { ensurePreview(); ctx.drawImage(P.prevCv, 0, 0, w, h); }
    else ctx.drawImage(P.fillCv, 0, 0, w, h);
    // fill animations: the color grows out from where it was tapped
    if (anims.length) {
      anims = anims.filter(function (a) {
        var k = Math.min(1, (t - a.t0) / a.dur);
        if (k >= 1) { paintRegion(a.r); if (!V.prev) { ctx.drawImage(P.fillCv, 0, 0, w, h); } return false; }
        if (!V.prev) { ctx.save(); ctx.beginPath(); ctx.arc(a.x, a.y, Math.max(0.5, a.R * ease(k)), 0, Math.PI * 2); ctx.clip(); ctx.drawImage(a.sp.cv, a.sp.x, a.sp.y, a.sp.w, a.sp.h); ctx.restore(); }
        more = true; return true;
      });
    }
    if (V.hi && !V.prev) { ctx.globalAlpha = 0.3 + 0.22 * Math.sin(t / 260); ctx.drawImage(P.hlCv, 0, 0, w, h); ctx.globalAlpha = 1; more = true; }
    if (flash) {
      var fk = (t - flash.t0) / 420;
      if (fk >= 1) flash = null; else { ctx.globalAlpha = 0.55 * (1 - fk); ctx.drawImage(flash.sp.cv, flash.sp.x, flash.sp.y, flash.sp.w, flash.sp.h); ctx.globalAlpha = 1; more = true; }
    }
    if (hint) {
      var hk = (t - hint.t0) / 2600;
      if (hk >= 1 || P.filled[hint.r]) hint = null;
      else {
        ctx.globalAlpha = 0.25 + 0.45 * Math.abs(Math.sin(hk * Math.PI * 4)); ctx.drawImage(hint.sp.cv, hint.sp.x, hint.sp.y, hint.sp.w, hint.sp.h); ctx.globalAlpha = 1;
        more = true;
      }
    }
    if (close) strokeEdges(s);
    else { ctx.globalAlpha = V.prev ? V.line * 0.3 : V.line; ctx.drawImage(P.lineCv, 0, 0, w, h); ctx.globalAlpha = 1; }
    var bl = V.prev ? P.prevBlendCv : P.blendCv;
    if (bl) { ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * view.tx, dpr * view.ty); ctx.imageSmoothingEnabled = !close; ctx.drawImage(bl, 0, 0, w, h); }
    // hint ring (screen space)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (hint) {
      var hx = P.res.poleX[hint.r] * s + view.tx, hy = P.res.poleY[hint.r] * s + view.ty, ph = ((t - hint.t0) % 900) / 900;
      ctx.strokeStyle = 'rgba(232,140,0,' + (1 - ph) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, 10 + ph * 36, 0, Math.PI * 2); ctx.stroke();
    }
    if (V.num && !V.prev) drawNumbers(s);
    if (more) requestDraw();
  }
  function drawNumbers(s) {
    var res = P.res, rect = cv.getBoundingClientRect(), W = rect.width, Hh = rect.height, min = V.labMin, lastF = -1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var halo = V.under;
    ctx.fillStyle = '#4b4b57'; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineJoin = 'round';
    for (var r = 0; r < res.count; r++) {
      if (P.filled[r]) continue;
      var f = res.font[r] * V.lab * s;
      if (f < min) continue;
      var x = res.poleX[r] * s + view.tx, y = res.poleY[r] * s + view.ty;
      if (x < -f || y < -f || x > W + f || y > Hh + f) continue;
      f = Math.min(f, 160);
      var fr = Math.round(f * 2) / 2;
      if (fr !== lastF) { ctx.font = '600 ' + fr + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'; lastF = fr; ctx.lineWidth = Math.max(2, fr / 5); }
      var txt = String(res.regColor[r] + 1);
      if (halo) ctx.strokeText(txt, x, y + fr * 0.04);
      ctx.fillText(txt, x, y + fr * 0.04);
    }
  }

  /* ---------------- celebration ---------------- */
  function celebrate() {
    $('done').hidden = false;
    var c = $('confetti'), r = c.getBoundingClientRect(), g = c.getContext('2d');
    c.width = Math.max(1, r.width); c.height = Math.max(1, r.height);
    var parts = [], cols = P.colors.length ? P.colors : ['#e8a33d'];
    for (var i = 0; i < 140; i++) parts.push({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * 0.6, vx: (Math.random() - 0.5) * 2.4, vy: 2 + Math.random() * 3.5, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3, s: 5 + Math.random() * 7, c: cols[i % cols.length] });
    var t0 = now();
    (function step() {
      if ($('done').hidden) return;
      g.clearRect(0, 0, c.width, c.height);
      parts.forEach(function (p) { p.x += p.vx; p.y += p.vy; p.a += p.va; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore(); });
      if (now() - t0 < 4200) requestAnimationFrame(step); else g.clearRect(0, 0, c.width, c.height);
    })();
    saveState(true);
  }

  /* ---------------- export ---------------- */
  function renderTo(W, Hh, kind) {
    var c = makeCanvas(W, Hh), g = c.getContext('2d'), k = W / P.w;
    g.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, Hh);
    if (kind === 'preview') { ensurePreview(); g.drawImage(P.prevCv, 0, 0, W, Hh); g.globalAlpha = 0.18; g.drawImage(P.lineCv, 0, 0, W, Hh); g.globalAlpha = 1; if (P.prevBlendCv) g.drawImage(P.prevBlendCv, 0, 0, W, Hh); return c; }
    if (kind === 'art') g.drawImage(P.fillCv, 0, 0, W, Hh);
    g.globalAlpha = kind === 'template' ? Math.max(0.55, V.line) : V.line; g.drawImage(P.lineCv, 0, 0, W, Hh); g.globalAlpha = 1;
    if (kind === 'art' && P.blendCv) g.drawImage(P.blendCv, 0, 0, W, Hh);
    var res = P.res; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = kind === 'template' ? '#333338' : '#4b4b57';
    var minF = kind === 'template' ? 5 : 4;
    for (var r = 0; r < res.count; r++) {
      if (kind === 'art' && P.filled[r]) continue;
      var f = res.font[r] * V.lab * k;
      if (f < minF) { if (kind !== 'template') continue; f = minF; }
      g.font = '600 ' + f.toFixed(1) + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      g.fillText(String(res.regColor[r] + 1), res.poleX[r] * k, res.poleY[r] * k + f * 0.04);
    }
    return c;
  }
  function withLegend(art) {
    var W = art.width, u = Math.max(14, Math.round(W / 60)), cell = u * 6, cols = Math.max(1, Math.floor((W - u) / cell)), rows = Math.ceil(P.k / cols);
    var Hh = art.height + u * 1.5 + rows * u * 2.2 + u, c = makeCanvas(W, Math.round(Hh)), g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(art, 0, 0);
    g.textBaseline = 'middle'; g.font = '600 ' + Math.round(u * 0.8) + 'px system-ui, sans-serif';
    for (var i = 0; i < P.k; i++) {
      var x = u / 2 + (i % cols) * cell, y = art.height + u * 1.5 + Math.floor(i / cols) * u * 2.2;
      g.fillStyle = P.colors[i]; g.fillRect(x, y, u * 1.6, u * 1.6); g.strokeStyle = '#333'; g.lineWidth = Math.max(1, u / 14); g.strokeRect(x, y, u * 1.6, u * 1.6);
      g.fillStyle = '#222'; g.fillText(String(i + 1), x + u * 2, y + u * 0.8);
    }
    return c;
  }
  function exportArt(o, kind) {
    if (!P) return toast('Load a picture first');
    finishAnims();
    var W = Math.max(16, o.w | 0), Hh = Math.max(16, Math.round(W * P.h / P.w));
    if (o.h && Math.abs(o.h - Hh) > 2) Hh = o.h | 0;
    var c = renderTo(W, Hh, kind), ext = o.ext || 'png', mime = o.mime || 'image/png';
    if (kind === 'template') { c = withLegend(c); ext = 'png'; mime = 'image/png'; }
    if (ext === 'jpg' || ext === 'jpeg') { var j = makeCanvas(c.width, c.height), jg = j.getContext('2d'); jg.fillStyle = '#fff'; jg.fillRect(0, 0, j.width, j.height); jg.drawImage(c, 0, 0); c = j; }
    // snicker-ui.js renames image downloads to "Pinax YYMMDDHHmm.png"; without it we name them the same way
    var name = window.SnickerUI ? APP + '.' + ext : fileName(ext);
    function save(href, revoke) {
      var a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      if (revoke) setTimeout(function () { URL.revokeObjectURL(href); }, 5000);
      toast('Saved ' + a.getAttribute('download'));
    }
    if (c.toBlob) c.toBlob(function (b) { if (b) save(URL.createObjectURL(b), true); else save(c.toDataURL(mime, o.quality), false); }, mime, o.quality);
    else save(c.toDataURL(mime, o.quality), false);
  }

  /* ---------------- saving: index, picture + map (once), progress (often) ---------------- */
  function index() { return lsGet('index', []); }
  function setIndex(list) { return lsTry('index', list); }
  function thumbOf() {
    var s = 120 / Math.max(P.w, P.h), c = makeCanvas(Math.max(1, Math.round(P.w * s)), Math.max(1, Math.round(P.h * s))), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    if (P.nFilled) g.drawImage(P.fillCv, 0, 0, c.width, c.height);
    else if (P.src) { g.globalAlpha = 0.35; g.drawImage(P.src, 0, 0, c.width, c.height); g.globalAlpha = 1; }
    g.globalAlpha = 0.6; g.drawImage(P.lineCv, 0, 0, c.width, c.height);
    try { return c.toDataURL('image/jpeg', 0.7); } catch (e) { return ''; }
  }
  function updateIndex() {
    if (!P) return;
    var list = index().filter(function (m) { return m.id !== P.id; });
    list.unshift({ id: P.id, name: P.name, created: P.created, updated: Date.now(), n: P.nFilled, total: P.res.count, thumb: thumbOf() });
    if (!setIndex(list)) { list[0].thumb = ''; setIndex(list); }
    renderGallery();
  }
  function imageData(cnv, scale, q) {
    var c = cnv;
    if (scale < 1) { c = makeCanvas(Math.max(8, Math.round(cnv.width * scale)), Math.max(8, Math.round(cnv.height * scale))); c.getContext('2d').drawImage(cnv, 0, 0, c.width, c.height); }
    try { return c.toDataURL('image/jpeg', q); } catch (e) { return ''; }
  }
  function saveHeavy() {
    if (!P) return Promise.resolve(false);
    var p = P, bytes = PBN.encodeIdx(p.res.idx);
    var z = canZip() ? zip(bytes, false).then(function (b) { return { z: 1, b: b }; }, function () { return { z: 0, b: bytes }; }) : Promise.resolve({ z: 0, b: bytes });
    return z.then(function (m) {
      if (p !== P) return false;
      var lab = Array.from(p.res.lab, function (v) { return Math.round(v * 100) / 100; });
      var rec = { v: 1, w: p.w, h: p.h, settings: p.settings, seed: p.seed, k: p.k, lab: lab, base: p.base, map: b64(m.b), z: m.z, img: '' };
      if (p.focus) rec.fm = b64(PBN.encodeIdx(p.focus.m));
      // the picture is only needed for the faint underlay and for making the puzzle again: shrink it until it fits
      var tries = p.src ? [[1, 0.85], [0.75, 0.75], [0.55, 0.65], [0.4, 0.55], [0, 0]] : [[0, 0]];
      for (var i = 0; i < tries.length; i++) {
        rec.img = tries[i][0] ? imageData(p.src, tries[i][0], tries[i][1]) : '';
        if (lsTry('p.' + p.id, rec)) {
          if (i > 0) toast(tries[i][0] ? 'Storage is nearly full: the saved copy of the picture was made smaller' : 'Storage is full: the picture itself was not saved (the puzzle was)');
          if (!tries[i][0]) p.imgLost = true;
          p.unsaved = false;
          return true;
        }
      }
      p.unsaved = true;
      toast('Storage is full: delete an older puzzle (Puzzles) so this one can be saved');
      return false;
    });
  }
  function saveState(withIndex) {
    if (!P) return;
    clearTimeout(saveStateSoon.t);
    if (P.unsaved) return;
    var bits = new Uint8Array((P.res.count + 7) >> 3);
    for (var r = 0; r < P.res.count; r++) if (P.filled[r]) bits[r >> 3] |= 1 << (r & 7);
    var st = { colors: P.colors, ov: P.overrides, f: b64(bits), sel: P.sel, n: P.nFilled, style: P.styleId, sk: P.styleK };
    if (!lsTry('s.' + P.id, st)) { toast('Storage is full: progress could not be saved. Delete an older puzzle in Puzzles.'); return; }
    var now2 = Date.now();
    if (withIndex || !saveState.lastIndex || now2 - saveState.lastIndex > 4000) { saveState.lastIndex = now2; updateIndex(); }
  }
  function saveStateSoon() { clearTimeout(saveStateSoon.t); saveStateSoon.t = setTimeout(function () { saveState(false); }, 450); }
  addEventListener('pagehide', function () { if (P) saveState(true); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && P) saveState(true); });

  function openPuzzle(id) {
    var rec = lsGet('p.' + id, null), st = lsGet('s.' + id, {}) || {}, meta = index().filter(function (m) { return m.id === id; })[0] || {};
    if (!rec || !rec.map) { toast('This puzzle could not be read'); return Promise.resolve(false); }
    if (P) saveState(true);
    showBusy('Opening the puzzle');
    var bytes = unb64(rec.map);
    var unz = rec.z ? (canZip() ? zip(bytes, true) : Promise.reject(new Error('this browser cannot unpack it'))) : Promise.resolve(bytes);
    return frame().then(function () { return unz; }).then(function (b) {
      var idx = PBN.decodeIdx(b, rec.w * rec.h);
      var res = PBN.build(idx, rec.w, rec.h);
      res.lab = new Float32Array(rec.lab); res.k = rec.k;
      res.hex = rec.base || [];
      for (var c = res.hex.length; c < res.k; c++) res.hex.push(PBN.lab2hex(res.lab[c * 3], res.lab[c * 3 + 1], res.lab[c * 3 + 2]));
      var filled = null;
      if (st.f) { var bits = unb64(st.f); filled = new Uint8Array(res.count); for (var r = 0; r < res.count; r++) filled[r] = (bits[r >> 3] >> (r & 7)) & 1; }
      var colors = (st.colors && st.colors.length === res.k) ? st.colors : res.hex.slice();
      return loadImg(rec.img).then(function (src) {
        var fm = rec.fm ? { w: rec.w, h: rec.h, m: PBN.decodeIdx(unb64(rec.fm), rec.w * rec.h) } : null;
        setup({ id: id, name: meta.name || 'Puzzle', created: meta.created || Date.now(), orig: null, src: src, focus: fm }, res, rec.settings || DEF,
          { colors: colors, base: res.hex.slice(), seed: rec.seed, overrides: st.ov, filled: filled, sel: st.sel, style: st.style || 'flat', styleK: st.sk });
        S = Object.assign({}, DEF, rec.settings || {}); settingsToControls(S); pending = false; applyBtn.hidden = true;
        seedBump = (rec.seed || 1) - 1;
        if (!src) P.imgLost = true;
        hideBusy(); renderGallery(); syncTools();
        $('regionInfo').textContent = res.count + ' regions, ' + res.k + ' colors.';
        return true;
      });
    }).catch(function (e) { console.error(e); hideBusy(); toast('This puzzle could not be opened: ' + (e && e.message || e)); return false; });
  }
  function loadImg(url) {
    return new Promise(function (res) {
      if (!url) return res(null);
      var im = new Image();
      im.onload = function () { var c = makeCanvas(im.naturalWidth || im.width, im.naturalHeight || im.height); c.getContext('2d').drawImage(im, 0, 0); res(c); };
      im.onerror = function () { res(null); };
      im.src = url;
    });
  }
  function deletePuzzle(id) {
    lsDel('p.' + id); lsDel('s.' + id);
    setIndex(index().filter(function (m) { return m.id !== id; }));
    if (P && P.id === id) {
      P = null; lsDel('current'); H = { undo: [], redo: [] };
      $('pbar').innerHTML = ''; $('pbarWrap').hidden = true; $('palList').innerHTML = ''; $('welcome').hidden = false; $('topbar').hidden = true; $('regionInfo').textContent = '';
      syncTools(); requestDraw();
    }
    renderGallery();
  }
  function renderGallery() {
    var g = $('gallery'), list = index(); g.innerHTML = '';
    if (!list.length) { g.innerHTML = '<div class="pnx-empty">No saved puzzles yet.</div>'; }
    list.forEach(function (m) {
      var it = document.createElement('div'); it.className = 'pnx-gi' + (P && P.id === m.id ? ' cur' : ''); it.dataset.id = m.id;
      var pct = m.total ? Math.floor(m.n / m.total * 100) : 0, d = new Date(m.updated || m.created || Date.now());
      it.innerHTML = '<img alt="" data-a="open">' +
        '<div class="pnx-gmeta" data-a="open"><b></b><span>' + (m.n === m.total && m.total ? 'Finished ✓' : pct + '% painted') + ' · ' + d.toLocaleDateString() + '</span></div>' +
        '<div class="pnx-gbtns"><button type="button" data-a="open">' + (P && P.id === m.id ? 'Open ✓' : 'Open') + '</button><button type="button" data-a="del" title="Delete this puzzle">🗑</button></div>';
      it.querySelector('b').textContent = m.name || 'Puzzle';
      if (m.thumb) it.querySelector('img').src = m.thumb;
      g.appendChild(it);
    });
    var bytes = 0;
    try { for (var i = 0; i < localStorage.length; i++) { var key = localStorage.key(i); if (key && key.indexOf(NS) === 0) bytes += (key.length + (localStorage.getItem(key) || '').length) * 2; } } catch (e) {}
    $('storeInfo').textContent = list.length + ' puzzle' + (list.length === 1 ? '' : 's') + ' saved on this device · about ' + (bytes / 1048576).toFixed(1) + ' MB';
  }
  $('gallery').addEventListener('click', function (e) {
    var a = e.target.closest('[data-a]'), it = e.target.closest('.pnx-gi'); if (!a || !it) return;
    var id = it.dataset.id;
    if (a.dataset.a === 'del') { if (window.confirm('Delete this puzzle and its painting?')) deletePuzzle(id); }
    else if (!P || P.id !== id) openPuzzle(id);
  });

  /* ---------------- start ---------------- */
  initShell();
  settingsToControls(S); viewToControls(); wireControls();
  if (V.full) document.body.classList.add('pnx-full');
  syncTools(); renderGallery();
  $('topbar').hidden = true;
  if (window.ResizeObserver) new ResizeObserver(function () { resize(); }).observe(viewer);
  addEventListener('resize', resize);
  resize();
  var cur = lsGet('current', null);
  if (cur && lsGet('p.' + cur, null)) openPuzzle(cur);
  else $('welcome').hidden = false;

  // the shared shelf: take a picture from it, or put the painting on it
  if (kit && kit.shelfButton) {
    if (window.SnickerShelf) SnickerShelf.mount({
      app: APP, button: kit.shelfButton,
      onImage: function (f) { (function go() { if (busy) setTimeout(go, 100); else loadFile(f); })(); },   // the last puzzle may still be opening
      getImage: function () { if (!P) throw new Error('choose a picture first'); finishAnims(); return renderTo(P.w * 2, P.h * 2, 'art'); },
      getMeta: function () { return { name: P ? P.name : '' }; }
    });
    else kit.shelfButton.hidden = true;   // offline: nothing to open
  }

  // a handle for tests and the console
  window.Pinax = { version: VERSION, get puzzle() { return P; }, get view() { return view; }, get history() { return H; }, tap: tap, toImage: toImage, regionAt: regionAt,
    selectColor: selectColor, undo: undo, redo: redo, openPuzzle: openPuzzle, deletePuzzle: deletePuzzle, newPuzzle: newPuzzle, loadSample: loadSample,
    applySettings: applySettings, openGuide: openGuide, blendSetup: blendSetup,
    focusStart: focusStart, focusDone: focusDone, focusCancel: focusCancel, focusUndo: focusUndo, focusApply: focusApply, focusState: function () { return FM; }, setStyle: setStyle, zoomStep: zoomStep, showStyleSheet: showStyleSheet, exportArt: exportArt, renderTo: renderTo, setRegionNumber: setRegionNumber, giveHint: giveHint, fitView: fitView, zoomAt: zoomAt,
    setColor: function (i, hex) { P.colors[i] = hex; renderPalList(); afterColors(); }, saveState: saveState, saveHeavy: saveHeavy, draw: draw, kit: function () { return kit; } };
})();
