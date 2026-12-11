/**
 * The code that runs inside the checker's browser (#895, D-480), as text: Playwright is given these strings, never functions, because a function
 * is serialised from compiled source and a build step can add helpers the page does not have. Nothing here is a model's: it is the checker's own
 * host page (the part of the app that frames the live frame, 358 px wide as the prototype's checker framed it at 390 px), the timing probe added to the frame, and the measurement of the prototype's
 * `check-live.cjs`. No template placeholders and no backticks: each is plain page code.
 */

/** Where the checker's pages live on its throwaway origin. No server listens there: every request is answered by the checker, or refused. */
export const CHECK_ORIGIN = 'https://live-check.invalid';
export const HOST_PATH = '/host.html';
export const FRAME_PATH = '/live-frame.html';
export const FRAME_SCRIPT_PATH = '/live-frame.js';

export const HOST_HTML = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Live check</title>
<style>html,body{margin:0;background:#888}iframe{display:block;width:358px;height:298px;border:0}</style>
</head><body><script src="/host.js"></script></body></html>`;
export const HOST_SCRIPT_PATH = '/host.js';

/**
 * The checker's host page, which does what the app's `LiveDrawing` does: frames /live-frame.html with sandbox="allow-scripts" (an opaque origin),
 * waits for the frame's hello, checks the pen's version, sends the program, the colour scheme, the seed and the fonts, sizes the frame to the
 * height the program asks for, and sends the reader's place with postMessage. It records what the frame says and nothing else.
 */
export const HOST_SCRIPT = String.raw`(function () {
  var init = window.__KS_INIT;
  var W = 358;
  var S = (window.__ks = { hello: null, kitMismatch: false, ready: false, size: null, now: '', errors: [], messages: 0, initAt: 0, readyAt: 0, sentAt: 0, probes: 0, tookMs: 0 });
  var frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('title', 'Live picture');
  document.body.appendChild(frame);
  var bytes = function (b64) {
    var raw = atob(b64); var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out.buffer;
  };
  window.addEventListener('message', function (e) {
    if (e.source !== frame.contentWindow || !e.data || typeof e.data !== 'object') return;
    S.messages++;
    var d = e.data;
    if (d.type === 'ks-hello') {
      S.hello = d.kitVersion;
      if (d.kitVersion !== init.kitVersion) { S.kitMismatch = true; return; }
      S.initAt = performance.now();
      frame.contentWindow.postMessage({ type: 'ks-init', program: init.program, dark: init.dark, seed: init.seed, fonts: init.fonts.map(function (f) { return { family: f.family, weight: f.weight, data: bytes(f.data) }; }) }, '*');
    } else if (d.type === 'ks-size') {
      S.size = d.h; frame.style.height = Math.round(W * d.h / 360) + 'px';
    } else if (d.type === 'ks-now') {
      S.now = String(d.text);
    } else if (d.type === 'ks-ready') {
      S.ready = true; S.readyAt = performance.now();
    } else if (d.type === 'ks-error') {
      if (S.errors.length < 20) S.errors.push(String(d.message));
    } else if (d.type === 'ks-probe') {
      S.probes = d.n; S.tookMs = performance.now() - S.sentAt;
    }
  });
  window.__send = function (state) { S.sentAt = performance.now(); frame.contentWindow.postMessage({ type: 'ks-state', state: state }, '*'); };
  frame.src = '/live-frame.html';
})();`;

/**
 * Added to the frame once the program is ready (through the browser's own protocol, which a page's policy does not govern): after the runner has
 * handled a state it tells the host page so, and the host measures the time from its own send. The listener is added after the runner's, so it
 * runs after the program's `onState` in the same event; a program that never returns never gets there, and the checker's own timer says so.
 */
export const FRAME_PROBE = String.raw`(function () {
  var n = 0;
  window.addEventListener('message', function (e) { if (e.data && e.data.type === 'ks-state') window.parent.postMessage({ type: 'ks-probe', n: ++n }, '*'); }, false);
  return true;
})()`;

/**
 * The measurement of the prototype's checker (`check-live.cjs`, `inFrame`), unchanged in what it finds except that a text's size is read in the
 * picture's units (see `small`). It returns { out: [{ k, t }], sig }:
 * the faults at this moment (kind and the words the writer is told) and a signature of the drawing.
 *   outside     a text box leaves the svg
 *   small       a text under 13 units (a data-small text may be 11 to 12 units). Measured in the picture's own units, as the writer is told the rule
 *               ("never under 13") and as the frame's own audit measures: the prototype measured pixels in a 358 px frame over a 360-unit plate, which
 *               made a text of exactly 13 units 12.9 px and a fault the writer could not see how to fix
 *   text/text   two texts overlap by more than 6 px squared
 *   text/shape  a text sits on a shape or line that is not its own (3 or more of 27 sample points)
 *   empty       fewer than 3 visible shapes besides the ground
 */
export const MEASURE = String.raw`(function () {
  if (!document.getElementById('__ck')) { var st = document.createElement('style'); st.id = '__ck'; st.textContent = 'svg, svg * { pointer-events: visiblePainted !important; }'; document.head.appendChild(st); }
  var svg = document.querySelector('svg'); var sr = svg.getBoundingClientRect(); var out = [];
  var vis = function (el) { for (var e = el; e && e.nodeType === 1; e = e.parentNode) { var cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.15) return false; if (e === svg) break; } return true; };
  var clear = function (c) { return c === 'none' || /^rgba\(.*,\s*0(\.0+)?\)$/.test(c) || c === 'transparent'; };
  var painted = function (e) { var cs = getComputedStyle(e); var f = !clear(cs.fill) && +cs.fillOpacity > 0.15; var s = !clear(cs.stroke) && +cs.strokeOpacity > 0.15 && parseFloat(cs.strokeWidth) > 0; return f || s; };
  var texts = Array.prototype.slice.call(svg.querySelectorAll('text')).filter(function (t) { return t.textContent.trim() && vis(t); }).map(function (t) { return { t: t, r: t.getBoundingClientRect() }; });
  var inter = function (a, c) { return Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) * Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top)); };
  for (var i = 0; i < texts.length; i++) {
    var A = texts[i]; var label = A.t.textContent.trim().slice(0, 40);
    if (A.r.left < sr.left - 1 || A.r.right > sr.right + 1 || A.r.top < sr.top - 1 || A.r.bottom > sr.bottom + 1) out.push({ k: 'outside', t: 'outside: "' + label + '"' });
    var size = parseFloat(getComputedStyle(A.t).fontSize);
    if (size < 11 - 0.01 || (size < 13 - 0.01 && !A.t.hasAttribute('data-small'))) out.push({ k: 'small', t: 'small: "' + label + '" is size ' + +size.toFixed(1) + ', the least is 13' });
    for (var j = i + 1; j < texts.length; j++) { var B = texts[j]; if (A.t.contains(B.t) || B.t.contains(A.t)) continue; if (inter(A.r, B.r) > 6) out.push({ k: 'text/text', t: 'text/text: "' + label + '" over "' + B.t.textContent.trim().slice(0, 40) + '"' }); }
    var own = A.t.getAttribute('data-own'); var hits = 0; var what = '';
    for (var gx = 1; gx <= 9; gx++) for (var gy = 1; gy <= 3; gy++) {
      var x = A.r.left + (A.r.width * gx) / 10; var y = A.r.top + A.r.height * (0.25 + 0.25 * (gy - 1));
      var stack = document.elementsFromPoint(x, y);
      for (var k = 0; k < stack.length; k++) {
        var e = stack[k];
        if (e === svg || !svg.contains(e)) continue;
        if (e.closest('text')) continue;
        if (e.closest('[data-bg]') || e.hasAttribute('data-swipe') || e.closest('defs')) continue;
        if (e.tagName === 'g' || e.tagName === 'svg') continue;
        if (!vis(e) || !painted(e)) continue;
        if (!clear(getComputedStyle(e).fill)) { var q = e.getBoundingClientRect(); if (q.left <= A.r.left + 1 && q.right >= A.r.right - 1 && q.top <= A.r.top + 1 && q.bottom >= A.r.bottom - 1) continue; }
        var part = e.closest('[data-part]');
        if (own && part && part.getAttribute('data-part') === own) continue;
        hits++; what = part ? part.getAttribute('data-part') : e.tagName; break;
      }
    }
    if (hits >= 3) out.push({ k: 'text/shape', t: 'text/shape: "' + label + '" sits on ' + what + ' (' + hits + '/27 points)' });
  }
  var shapes = Array.prototype.slice.call(svg.querySelectorAll('path,rect,circle,ellipse,polygon,line,polyline')).filter(function (e) { return !e.closest('[data-bg]') && !e.closest('defs') && vis(e) && painted(e); }).length;
  if (shapes < 3) out.push({ k: 'empty', t: 'empty: only ' + shapes + ' shapes' });
  var sig = 0; var s = svg.innerHTML; for (var m = 0; m < s.length; m++) sig = (sig * 31 + s.charCodeAt(m)) | 0;
  return { out: out, sig: sig };
})()`;
