// live-frame.js: the pen and the runner of the live code pictures (#895, D-477). Loaded only by live-frame.html, which the app frames
// as <iframe sandbox="allow-scripts"> under a Content-Security-Policy of its own (packages/ui/src/scroll/picture/README.md, "Live pictures").
//
// Two parts:
//  1. the PEN: step 7 round 6's kit.js (the prototype's `tmp/step7/looks6/kit.js`, the pen of the "Ink sketch" look: sha256 below), copied
//     byte for byte between the BEGIN and END markers. The programs a model writes use exactly this pen's calls (kit.part, kit.label,
//     kit.follow, kit.drag, kit.tap, kit.animate, ...) and were checked against it, so it is not edited and not improved here. To take a
//     newer pen: replace the section, change the sha256 below and KIT_VERSION (and LIVE_PICTURE_KIT_VERSION in scroll-model), and retire or
//     re-check every stored program. apps/client/platform/live-frame.test.ts holds the three to one another.
//  2. the RUNNER: the page sends the program with postMessage; the runner builds the pen, runs the program with `new Function` and the five
//     names the prototype gave it (svg, kit, MIX, onState, setNow), and tells the page its size, a line of status, an error, that it is ready.
//
// KIT_SHA256 is the sha256 of the section between the markers, without the marker lines.
const KIT_VERSION = 'ink-sketch-r6.1';
const KIT_SHA256 = 'cda7d1b5ba7ed3487f11c82f3b3836d963cd4121aa3fec49ae70926eb5134ea3';
// ---- BEGIN KIT (kit.js, step 7 round 6) -----------------------------------------------------------------------------------
// kit.js: the shared pen for every picture style (step 7 round 6, #895). The owner (Q28 correction, 9 Dec) wants a library of
// picture styles, not one look: Ink and Sketchbook stay separate, more styles are designed, each Scroll gets its own style and a
// series shares one. So the pen takes a style. Every kind (kind-*.js) and every live-code program draws with the same calls;
// the style decides the fonts, colours, line wobble, how a shape is filled and revealed, the ground, the highlight and the figure.
//
//   const k = KIT.start(svg, { style: 'ink' | 'sketch' | 'mix' | ..., dark, accent, seed: 'any string' });
//   k.pal                 colours for the style, scheme and accent (keys listed at basePalette)
//   k.style               the style object; k.id(name) gives an id unique to this svg (for defs)
//   k.layer(name)         <g> layers in paint order: ground, back, shapes, lines, labels, top
//   k.pen / k.penFor(id)  seeded paths drawn with the style's wobble: line, poly, rect, circle, ellipse, arc, curve, blob, arrow
//   k.part(id, o)         a shape with three looks: not reached, reached, accent (what the paragraph is about);
//                         o.kind 'fill' | 'line', o.fill 'light' for a big shape, o.tone 'warm' | 'cool', o.width, o.head.
//                         part.set(level 0..1, focus 0..1) glides between them. part.ink / part.acc / part.ghost / part.g.
//   k.text(where, s, o)   a label in the style's lettering with a paper halo, wrapped to o.maxW; label.tone(name)
//   k.measure(s, size, o) the width of s in the style's lettering
//   k.swipe(box)          the style's highlight behind a label; swipe.set(0..1)
//   k.place(label, box, sides, gap)   puts a label beside a box where it hits no other label or shape and stays inside
//   k.block(box) / k.blockPart(part)  adds an obstacle for later labels
//   k.figure(x, feetY, h, pose, o)    the style's person: stand | point | walk | think | wave
//   k.finish(H)           sets the viewBox to 0 0 360 H (H clamped to 220..360) and lays the style's ground
//   k.audit()             geometry self-check
//   KIT.style(def)        registers a style (see DEFAULTS); KIT.styles() lists them in order; window.MIX is the same object.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const ramp = (v, a, b) => clamp((v - a) / (b - a));
  const f1 = (n) => Math.round(n * 10) / 10;

  // ------------------------------------------------------------------ colours
  // Text colours meet WCAG AA on paper (4.5:1); shapes that carry meaning meet 3:1. Warm and cool are see-through fills with a
  // solid line (owner Q15 A). Exactly one accent, chosen on the page: Ammer blue, marker yellow or red.
  const BASE = {
    light: { paper: '#FBF7EC', ink: '#111111', ink2: '#4A463D', faint: '#6B6555', pencil: '#9A937E', dot: '#E0D6B8', well: '#EFE8D3', rule: '#DCD4BD',
      onInk: '#FBF7EC', warm: '#B4510F', warmSee: 'rgba(199,91,18,0.20)', cool: '#2F66C2', coolSee: 'rgba(63,120,214,0.20)' },
    dark: { paper: '#16140F', ink: '#EDE6D3', ink2: '#C4BCA7', faint: '#A59D88', pencil: '#7C7561', dot: '#2E2A1F', well: '#24201A', rule: '#3A352B',
      onInk: '#16140F', warm: '#F08A4B', warmSee: 'rgba(240,138,75,0.22)', cool: '#7FA8F0', coolSee: 'rgba(127,168,240,0.22)' },
  };
  const ACCENTS = {
    blue: {
      light: { acc: '#1B2FB8', accText: '#1B2FB8', accLine: '#1B2FB8', onAcc: '#FBF7EC', swipe: 'rgba(27,47,184,0.16)', accSee: 'rgba(27,47,184,0.16)' },
      dark: { acc: '#8FA2FF', accText: '#A9B7FF', accLine: '#8FA2FF', onAcc: '#111111', swipe: 'rgba(143,162,255,0.22)', accSee: 'rgba(143,162,255,0.20)' } },
    marker: {
      light: { acc: '#F2BE22', accText: '#111111', accLine: '#111111', onAcc: '#111111', swipe: 'rgba(242,190,34,0.62)', accSee: 'rgba(242,190,34,0.45)' },
      dark: { acc: '#F2C94C', accText: '#F7D774', accLine: '#F2C94C', onAcc: '#111111', swipe: 'rgba(242,201,76,0.30)', accSee: 'rgba(242,201,76,0.28)' } },
    red: {
      light: { acc: '#C8401A', accText: '#B23A16', accLine: '#C8401A', onAcc: '#FFF8EE', swipe: 'rgba(200,64,26,0.15)', accSee: 'rgba(200,64,26,0.16)' },
      dark: { acc: '#FF7B54', accText: '#FF936F', accLine: '#FF7B54', onAcc: '#111111', swipe: 'rgba(255,123,84,0.22)', accSee: 'rgba(255,123,84,0.20)' } },
  };
  const palette = (dark, accent) => Object.assign({ dark: !!dark, accent: ACCENTS[accent] ? accent : 'blue' },
    BASE[dark ? 'dark' : 'light'], (ACCENTS[accent] || ACCENTS.blue)[dark ? 'dark' : 'light']);
  const font = { hand: '"Patrick Hand", "Comic Neue", "Chalkboard SE", "Segoe Print", sans-serif', serif: '"Source Serif 4", Georgia, "Times New Roman", serif' };
  const fontFamilies = ['Patrick+Hand', 'Source+Serif+4:wght@400;600;700'];

  // ------------------------------------------------------------------ seeded randomness (nothing re-jitters per frame)
  const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const rng = (seed) => { let a = (typeof seed === 'number' ? seed : hash(seed)) >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

  // ------------------------------------------------------------------ the pen
  const catmull = (pts, closed) => {
    const n = pts.length; if (n < 2) return '';
    const P = (i) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
    let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`;
    }
    return closed ? d + 'Z' : d;
  };
  const pen = (seed, wob = 1) => {
    const r = rng(seed); const j = (a) => (r() - 0.5) * 2 * a * wob;
    const line = (x1, y1, x2, y2, amp = 1) => {
      const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
      const bow = j(Math.min(2.4, L * 0.02 + 0.4) * amp);
      return `M${f1(x1 + j(0.6 * amp))} ${f1(y1 + j(0.6 * amp))}Q${f1((x1 + x2) / 2 + nx * bow)} ${f1((y1 + y2) / 2 + ny * bow)} ${f1(x2 + j(0.6 * amp))} ${f1(y2 + j(0.6 * amp))}`;
    };
    // A wobbly closed outline through points (corners kept roughly where they are).
    const shake = (pts, amp) => pts.map(([x, y]) => [x + j(amp), y + j(amp)]);
    const poly = (pts, closed = false, amp = 1) => {
      if (!closed) return pts.slice(1).map((p, i) => line(pts[i][0], pts[i][1], p[0], p[1], amp)).join('');
      // Closed: densify each edge so the shape stays straight-ish but hand-drawn.
      const dense = [];
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; const n = Math.max(2, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 26)); for (let k = 0; k < n; k++) dense.push([lerp(p[0], q[0], k / n), lerp(p[1], q[1], k / n)]); });
      return catmull(shake(dense, 0.7 * amp), true);
    };
    const rect = (x, y, w, h, rad = 6, amp = 1) => {
      rad = Math.min(rad, w / 2, h / 2); const pts = [];
      const corner = (cx, cy, a0) => { for (let k = 0; k <= 2; k++) { const a = a0 + (k / 2) * Math.PI / 2; pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]); } };
      const edge = (x1, y1, x2, y2) => { const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / 30)); for (let k = 1; k < n; k++) pts.push([lerp(x1, x2, k / n), lerp(y1, y2, k / n)]); };
      corner(x + w - rad, y + rad, -Math.PI / 2); edge(x + w, y + rad, x + w, y + h - rad);
      corner(x + w - rad, y + h - rad, 0); edge(x + w - rad, y + h, x + rad, y + h);
      corner(x + rad, y + h - rad, Math.PI / 2); edge(x, y + h - rad, x, y + rad);
      corner(x + rad, y + rad, Math.PI); edge(x + rad, y, x + w - rad, y);
      return catmull(shake(pts, 0.6 * amp), true);
    };
    const ellipse = (cx, cy, rx, ry, amp = 1) => {
      const n = Math.max(12, Math.round((rx + ry) / 4)); const off = r() * 6.28; const pts = [];
      const wv = Math.min(0.025, 1.6 / Math.max(rx, ry, 1)); // at most about 1.6 units of wobble, so a big orbit stays an ellipse
      for (let k = 0; k < n; k++) { const a = off + (k / n) * Math.PI * 2; const s = 1 + j(wv * amp); pts.push([cx + Math.cos(a) * rx * s, cy + Math.sin(a) * ry * s]); }
      return catmull(pts, true);
    };
    const circle = (cx, cy, rad, amp = 1) => ellipse(cx, cy, rad, rad, amp);
    const arc = (cx, cy, rad, a0, a1, amp = 1) => {
      const n = Math.max(4, Math.round(Math.abs(a1 - a0) * rad / 14)); const pts = [];
      for (let k = 0; k <= n; k++) { const a = lerp(a0, a1, k / n); const s = k === 0 || k === n ? 1 : 1 + j(Math.min(0.02, 1.4 / Math.max(rad, 1)) * amp); pts.push([cx + Math.cos(a) * rad * s, cy + Math.sin(a) * rad * s]); }
      return catmull(pts, false);
    };
    const curve = (pts, amp = 1) => catmull(pts.map((p, i) => (i === 0 || i === pts.length - 1 ? p : [p[0] + j(0.5 * amp), p[1] + j(0.5 * amp)])), false);
    const blob = (cx, cy, rx, ry, lumpy = 0.08) => {
      const n = 9; const off = r() * 6.28; const pts = [];
      for (let k = 0; k < n; k++) { const a = off + (k / n) * Math.PI * 2; const s = 1 + j(lumpy); pts.push([cx + Math.cos(a) * rx * s, cy + Math.sin(a) * ry * s]); }
      return catmull(pts, true);
    };
    // An arrow along points: { shaft, head } path strings; the head is a hand-drawn open V at the last point.
    const arrow = (pts, o = {}) => {
      const size = o.head || 9; const a = pts[pts.length - 2], b = pts[pts.length - 1];
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]); const spread = 0.5;
      const h1 = [b[0] - Math.cos(ang - spread) * size, b[1] - Math.sin(ang - spread) * size];
      const h2 = [b[0] - Math.cos(ang + spread) * size, b[1] - Math.sin(ang + spread) * size];
      const shaft = pts.length === 2 ? line(a[0], a[1], b[0], b[1]) : curve(pts);
      const head = `M${f1(h1[0] + j(0.4))} ${f1(h1[1] + j(0.4))}L${f1(b[0])} ${f1(b[1])}L${f1(h2[0] + j(0.4))} ${f1(h2[1] + j(0.4))}`;
      return { shaft, head, angle: ang };
    };
    return { line, poly, rect, circle, ellipse, arc, curve, blob, arrow, rnd: r };
  };

  // ------------------------------------------------------------------ the picture's state (for programs that get a state object)
  // state = { beat, t, upTo, upToNext, lit, reduced }: items reached as a continuous number; upTo undefined shows all.
  const reached = (state, total) => {
    if (!state || state.upTo === undefined || state.upTo === null) return total;
    const a = Math.min(total, state.upTo); const b = state.upToNext === undefined || state.upToNext === null ? total : Math.min(total, state.upToNext);
    return state.reduced ? a : lerp(a, b, ease(clamp(state.t || 0)));
  };
  const isLit = (state, id) => !!(state && state.lit && state.lit.indexOf(id) >= 0);

  // ------------------------------------------------------------------ styles
  // A style is a plain object; anything it leaves out comes from DEFAULTS (which is round 5's "Ink sketch").
  //   id, name, short, blurb, suits      shown on the page; suits: subject areas the style fits best
  //   font { hand, serif }, fontFamilies the label lettering (hand) and a second face; Google Fonts families to load
  //   fontLoad                           font strings the page waits for before drawing (document.fonts.load)
  //   type { upper, spacing, weight, italic }  lettering: capitals, letter spacing in em, weight, italic
  //   wobble                             hand-drawn wobble of the pen, 0 = clean geometry
  //   accent, accents                    the default accent and the accents the style offers (palette decides the colours)
  //   palette(dark, accent)              every colour key of basePalette
  //   halo                               width of the paper halo behind labels
  //   part(pal, o, ctx, base)            changes to a part's look; returns fields of base (see basePart)
  //   defs(k, defs)                      adds patterns and filters once per picture; name them with k.id('name')
  //   ground(k, H, g)                    draws the background into the ground layer (mark it data-bg)
  //   swipe(k, box, o)                   the highlight behind a label: returns { el, set(0..1) }
  //   figure(k, x, feetY, h, pose, o)    the person
  //   css                                extra page CSS for the plate (the page adds background and the caption font)
  const DEFAULTS = {
    id: 'mix', name: 'Ink sketch', short: 'Ink sketch', blurb: '', suits: [],
    font, fontFamilies, fontLoad: ['16px "Patrick Hand"'],
    type: { upper: false, spacing: 0, weight: 400, italic: false },
    wobble: 1, accent: 'blue', accents: ['blue', 'marker', 'red'],
    palette, halo: 3.5,
    part: null, defs: null, ground: null, swipe: null, figure: null, css: '',
  };
  const STYLES = {}; const ORDER = [];
  const style = (def) => {
    const parent = def.extends ? STYLES[def.extends] : DEFAULTS;
    const s = Object.assign({}, parent, def);
    s.type = Object.assign({}, parent.type, def.type || {});
    STYLES[s.id] = s; if (!ORDER.includes(s.id)) ORDER.push(s.id);
    return s;
  };
  const styleOf = (id) => STYLES[id] || STYLES.mix || DEFAULTS;

  // The default look of a part (round 5): dotted pencil ghost, solid ink, accent fill; big shapes pale with an ink outline;
  // warm and cool see-through with a solid line. A style's part() returns only what it changes.
  //   ghost { stroke, width, dash, opacity }   not reached yet
  //   fill, stroke, width                      reached; hatch: a fill url drawn over the fill; filter: on the outline
  //   accFill, accStroke, accWidth, accHatch   the accent look
  //   reveal 'fade' | 'draw'                   fill parts fade in, or their outline draws on while the fill fades in
  //   double                                   a second, offset outline (px), as if drawn twice
  //   glow                                     colour behind an accented line
  const basePart = (pal, o, c) => ({
    ghost: { stroke: pal.pencil, width: c.line ? 2.2 : 2, dash: '0.1 6', opacity: 1 },
    fill: c.line ? 'none' : c.tone ? pal[c.tone + 'See'] : c.light ? pal.well : (o.fill && o.fill !== 'light' ? o.fill : pal.ink),
    stroke: c.tone ? pal[c.tone] : pal.ink, width: c.w,
    accFill: c.line ? 'none' : (o.accFill || (c.light ? pal.accSee : pal.acc)),
    accStroke: c.line ? pal.accLine : (pal.accent === 'marker' ? pal.ink : pal.acc), accWidth: c.line ? c.w + 0.6 : c.w,
    hatch: null, accHatch: null, filter: null, reveal: 'fade', double: 0, glow: c.line ? pal.swipe : null,
  });

  // ------------------------------------------------------------------ a drawing context
  let UID = 0;
  const start = (svg, o = {}) => {
    const uid = ++UID; const W = 360; let H = o.H || 300;
    const S = styleOf(o.style);
    const acc = S.accents.includes(o.accent) ? o.accent : S.accent;
    const pal = S.palette(!!o.dark, acc);
    const seed = String(o.seed || 'ks');
    const wob = S.wobble;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('font-family', S.font.hand);
    svg.setAttribute('data-style', S.id);
    const defs = el('defs', {}, svg);
    const layers = {};
    ['ground', 'back', 'shapes', 'lines', 'labels', 'top'].forEach((n) => { layers[n] = el('g', { 'data-layer': n }, svg); });
    layers.ground.setAttribute('aria-hidden', 'true');
    const layer = (name) => layers[name] || layers.shapes;
    const where = (w) => (typeof w === 'string' ? layer(w) : w || layers.shapes);
    const obstacles = []; // { x, y, width, height, own }
    let swipes = 0;
    const labels = [];
    const id = (name) => `k${uid}-${name}`;

    const k = { W, get H() { return H; }, pal, font: S.font, style: S, svg, defs, layer, id, uid,
      pen: pen(seed, wob), penFor: (pid) => pen(seed + ':' + pid, wob), el };
    if (S.defs) S.defs(k, defs);
    const cap = { 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };

    const allParts = [];
    k.part = (pid, opt) => {
      const g = el('g', { 'data-part': pid }, where(opt.layer || (opt.kind === 'line' ? 'lines' : 'shapes')));
      const line = opt.kind === 'line';
      const w = opt.width || (line ? 3 : 2.2);
      const tone = opt.tone === 'warm' || opt.tone === 'cool' ? opt.tone : null;
      const c = { line, light: opt.fill === 'light', tone, w, id: pid, k };
      const base = basePart(pal, opt, c);
      const L = S.part ? Object.assign({}, base, S.part(pal, opt, c, base) || {}) : base;
      const d = opt.d;
      const ghost = el('path', { d, fill: 'none', stroke: L.ghost.stroke, 'stroke-width': L.ghost.width, 'stroke-dasharray': L.ghost.dash || null, ...cap, 'data-ob': '1' }, g);
      let glow = null, ink, acc, inkFill = null, inkHatch = null, inkLine, inkDouble = null, accLine;
      const dash = (e) => { e.setAttribute('pathLength', 1); e.setAttribute('stroke-dasharray', '1 1'); };
      const dbl = (parent, wd) => el('path', { d, fill: 'none', stroke: L.stroke, 'stroke-width': f1(wd), ...cap, transform: `translate(${L.double} ${f1(L.double * 0.6)})`, opacity: 0.75 }, parent);
      if (line) {
        if (L.glow) glow = el('path', { d, fill: 'none', stroke: L.glow, 'stroke-width': w + 9, ...cap, opacity: 0 }, g);
        if (L.double) { inkDouble = dbl(g, L.width * 0.55); dash(inkDouble); }
        ink = inkLine = el('path', { d, fill: 'none', stroke: L.stroke, 'stroke-width': L.width, ...cap, 'data-ob': '1', filter: L.filter }, g); dash(inkLine);
        acc = accLine = el('path', { d, fill: 'none', stroke: L.accStroke, 'stroke-width': L.accWidth, ...cap, opacity: 0, 'data-ob': '1' }, g); dash(accLine);
      } else {
        ink = el('g', { 'data-ink': '' }, g);
        inkFill = el('path', { d, fill: L.fill, stroke: 'none', 'data-ob': '1' }, ink);
        if (L.hatch) inkHatch = el('path', { d, fill: L.hatch, stroke: 'none' }, ink);
        if (L.double) { inkDouble = dbl(ink, L.width * 0.55); if (L.reveal === 'draw') dash(inkDouble); }
        inkLine = el('path', { d, fill: 'none', stroke: L.stroke, 'stroke-width': L.width, ...cap, 'data-ob': '1', filter: L.filter }, ink);
        if (L.reveal === 'draw') dash(inkLine);
        acc = el('g', { 'data-acc': '', opacity: 0 }, g);
        el('path', { d, fill: L.accFill, stroke: 'none', 'data-ob': '1' }, acc);
        if (L.accHatch) el('path', { d, fill: L.accHatch, stroke: 'none' }, acc);
        accLine = el('path', { d, fill: 'none', stroke: L.accStroke, 'stroke-width': L.accWidth, ...cap, 'data-ob': '1', filter: L.filter }, acc);
      }
      let hInk = null, hAcc = null;
      if (opt.head) {
        hInk = el('path', { d: opt.head, fill: 'none', stroke: L.stroke, 'stroke-width': L.width, ...cap, opacity: 0 }, g);
        hAcc = el('path', { d: opt.head, fill: 'none', stroke: L.accStroke, 'stroke-width': L.accWidth, ...cap, opacity: 0 }, g);
      }
      let last = '';
      const part = {
        id: pid, g, ghost, ink, acc, kind: line ? 'line' : 'fill', d, look: L,
        set(level, focus = 0) {
          level = clamp(level); focus = clamp(focus) * level;
          const key = level.toFixed(3) + '|' + focus.toFixed(3); if (key === last) return; last = key;
          ghost.setAttribute('opacity', ((1 - level) * L.ghost.opacity).toFixed(3));
          if (line) {
            const off = (1 - level).toFixed(4);
            inkLine.setAttribute('stroke-dashoffset', off); accLine.setAttribute('stroke-dashoffset', off);
            if (inkDouble) { inkDouble.setAttribute('stroke-dashoffset', off); inkDouble.setAttribute('opacity', level > 0 ? 0.75 : 0); }
            inkLine.setAttribute('opacity', level > 0 ? 1 : 0);
            accLine.setAttribute('opacity', focus.toFixed(3));
            if (glow) glow.setAttribute('opacity', (focus * level).toFixed(3));
          } else if (L.reveal === 'draw') {
            ink.setAttribute('opacity', level > 0 ? 1 : 0);
            const fa = ramp(level, 0.35, 1).toFixed(3);
            inkFill.setAttribute('opacity', fa); if (inkHatch) inkHatch.setAttribute('opacity', fa);
            inkLine.setAttribute('stroke-dashoffset', (1 - ramp(level, 0, 0.8)).toFixed(4));
            if (inkDouble) inkDouble.setAttribute('stroke-dashoffset', (1 - ramp(level, 0.2, 1)).toFixed(4));
            acc.setAttribute('opacity', focus.toFixed(3));
          } else {
            ink.setAttribute('opacity', level.toFixed(3));
            acc.setAttribute('opacity', focus.toFixed(3));
          }
          if (hInk) { hInk.setAttribute('opacity', ramp(level, 0.85, 1).toFixed(3)); hAcc.setAttribute('opacity', (ramp(level, 0.85, 1) * focus).toFixed(3)); }
        },
        bbox() { return inkLine.getBBox(); },
      };
      part.set(opt.level === undefined ? 0 : opt.level, 0);
      allParts.push(part);
      return part;
    };

    // Lettering. o: { x, y (baseline of the first line), size 16, weight, anchor, maxW, lines 2, min 14, tone, own,
    // font 'hand' | 'serif', halo true }. The style may set capitals, letter spacing, weight and italic.
    const T = S.type;
    const caseOf = (s) => (T.upper ? String(s).toUpperCase() : String(s));
    const letter = (t, size, o) => {
      t.setAttribute('font-family', o && (o.font === 'serif' || o.serif) ? S.font.serif : S.font.hand);
      t.setAttribute('font-weight', (o && o.weight) || T.weight);
      if (T.italic) t.setAttribute('font-style', 'italic');
      if (T.spacing) t.setAttribute('letter-spacing', f1(T.spacing * size)); else t.removeAttribute('letter-spacing');
    };
    k.measure = (s, size, o) => {
      const t = el('text', { x: 0, y: 0, 'font-size': size, opacity: 0 }, svg); letter(t, size, o); t.textContent = caseOf(s);
      const w = t.getComputedTextLength(); t.remove(); return w;
    };
    k.text = (w, str, o = {}) => {
      const size = o.size || 16;
      str = caseOf(str);
      const t = el('text', { x: o.x || 0, y: o.y || 0, 'font-size': size, 'text-anchor': o.anchor || 'middle' }, where(w || 'labels'));
      letter(t, size, o);
      if (o.halo !== false && S.halo) { t.setAttribute('paint-order', 'stroke'); t.setAttribute('stroke', pal.halo || pal.paper); t.setAttribute('stroke-width', S.halo); t.setAttribute('stroke-linejoin', 'round'); }
      if (o.own) t.setAttribute('data-own', o.own);
      if (o.small) t.setAttribute('data-small', '');
      const lh = o.lh || 1.12;
      let rows = [str]; let sz = size;
      if (o.maxW) {
        const measure = (s, z) => { t.setAttribute('font-size', z); if (T.spacing) t.setAttribute('letter-spacing', f1(T.spacing * z)); t.textContent = s; return t.getComputedTextLength(); };
        const wrap = (z) => { const out = []; let cur = ''; for (const word of str.split(/\s+/)) { const c = cur ? cur + ' ' + word : word; if (cur && measure(c, z) > o.maxW) { out.push(cur); cur = word; } else cur = c; } if (cur) out.push(cur); return out; };
        const maxLines = o.lines || 2; const min = o.min || 14;
        rows = wrap(sz);
        while ((rows.length > maxLines || Math.max(...rows.map((s) => measure(s, sz))) > o.maxW) && sz > min) { sz -= 0.5; rows = wrap(sz); }
        if (rows.length > maxLines) { rows = rows.slice(0, maxLines); rows[maxLines - 1] = rows[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
        t.textContent = '';
      }
      t.setAttribute('font-size', sz);
      if (T.spacing) t.setAttribute('letter-spacing', f1(T.spacing * sz));
      if (rows.length === 1) t.textContent = rows[0];
      else rows.forEach((s, i) => { const sp = el('tspan', { x: o.x || 0, dy: i === 0 ? 0 : f1(sz * lh) }, t); sp.textContent = s; });
      const lab = {
        el: t, rows: rows.length, size: sz, lh,
        tone(name) { const c = { ink: pal.ink, ink2: pal.ink2, faint: pal.faint, acc: pal.accText, onAcc: pal.onAcc, onInk: pal.onInk, warm: pal.warm, cool: pal.cool }[name] || pal.ink; if (t.__c !== c) { t.__c = c; t.setAttribute('fill', c); } return lab; },
        move(x, y, anchor) { t.setAttribute('x', f1(x)); t.setAttribute('y', f1(y)); if (anchor) t.setAttribute('text-anchor', anchor); t.querySelectorAll('tspan').forEach((s) => s.setAttribute('x', f1(x))); return lab; },
        box() { const b = t.getBBox(); return { x: b.x, y: b.y, width: b.width, height: b.height }; },
        height: rows.length * sz * lh, ascent: sz * 0.78,
      };
      lab.tone(o.tone || 'ink');
      labels.push(lab);
      return lab;
    };

    // The highlight behind a label (a marker swipe unless the style draws its own). swipe.set(v): 0 hidden, 1 fully on.
    k.swipe = (box, o = {}) => {
      if (S.swipe) return S.swipe(k, box, o);
      const p = pen(seed + ':sw:' + box.x.toFixed(0) + ':' + box.y.toFixed(0), Math.max(0.3, wob)); const r = p.rnd;
      const x0 = box.x - 5, x1 = box.x + box.width + 5, y0 = box.y + box.height * 0.12, y1 = box.y + box.height * 0.98;
      const dd = `M${f1(x0)} ${f1(y0 + r() * 2)}L${f1(x1)} ${f1(y0 - 1 + r() * 2)}L${f1(x1 - 2 + r() * 3)} ${f1(y1)}L${f1(x0 + r() * 3)} ${f1(y1 + r() * 1.5)}Z`;
      const cid = id(`s${++swipes}`);
      const cp = el('clipPath', { id: cid }, defs);
      const cr = el('rect', { x: x0 - 2, y: y0 - 4, width: 0, height: y1 - y0 + 8 }, cp);
      const s = el('path', { d: dd, fill: o.color || pal.swipe, 'clip-path': `url(#${cid})`, 'data-swipe': '1' }, where(o.layer || 'back'));
      let lastV = -1;
      return { el: s, set(v) { v = clamp(v); if (Math.abs(v - lastV) < 1e-3) return; lastV = v; cr.setAttribute('width', f1((x1 - x0 + 4) * v)); } };
    };
    k.clipId = () => id(`c${++swipes}`);

    // Obstacles for the label placer.
    k.block = (b, own) => { obstacles.push({ x: b.x, y: b.y, width: b.width, height: b.height, own }); };
    k.blockPart = (part, pad = 3) => {
      part.blocked = true;
      if (part.kind === 'line') {
        const L = part.ink.getTotalLength ? part.ink.getTotalLength() : 0; // pathLength=1 does not change getTotalLength
        const n = Math.max(2, Math.ceil(L / 7));
        for (let i = 0; i <= n; i++) { const q = part.ink.getPointAtLength((L * i) / n); obstacles.push({ x: q.x - pad, y: q.y - pad, width: pad * 2, height: pad * 2, own: part.id }); }
      } else { const b = part.ink.getBBox(); obstacles.push({ x: b.x - 1, y: b.y - 1, width: b.width + 2, height: b.height + 2, own: part.id }); }
    };
    const overlap = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
    // o.slide (or start option slide, on in the live-code frame): a spot that would leave the plate sideways is slid back inside.
    k.place = (lab, target, sides = ['right', 'left', 'below', 'above'], gap = 6, own, po = {}) => {
      const slide = po.slide === undefined ? !!o.slide : po.slide;
      const b0 = lab.box(); const h = lab.height; const asc = lab.ascent; void b0;
      const cands = [];
      const cx = target.x + target.width / 2, cy = target.y + target.height / 2;
      const shifts = [0, -10, 10, -20, 20, -32, 32];
      for (const side of sides) for (const s of shifts) {
        if (side === 'right') cands.push([target.x + target.width + gap, cy - h / 2 + asc + s, 'start']);
        if (side === 'left') cands.push([target.x - gap, cy - h / 2 + asc + s, 'end']);
        if (side === 'below') cands.push([cx + s * 1.5, target.y + target.height + gap + asc, 'middle']);
        if (side === 'above') cands.push([cx + s * 1.5, target.y - gap - h + asc, 'middle']);
        if (side === 'inside') cands.push([cx, cy - h / 2 + asc + s * 0.3, 'middle']);
      }
      let best = null;
      for (let [x, y, a] of cands) {
        lab.move(x, y, a);
        let b = lab.box();
        if (slide) {
          const dx = b.x < 3 ? 3 - b.x : b.x + b.width > W - 3 ? W - 3 - (b.x + b.width) : 0;
          // Only sideways: the height is often still provisional here (programs place labels before kit.finish).
          if (dx) { x += dx; lab.move(x, y, a); b = lab.box(); }
        }
        const r = { x: b.x - 2, y: b.y - 1, width: b.width + 4, height: b.height + 2 };
        let score = r.x < 2 || r.y < 2 || r.x + r.width > W - 2 || r.y + r.height > H - 2 ? 1e6 : 0;
        for (const ob of obstacles) if (!own || ob.own !== own) score += overlap(r, ob);
        if (!best || score < best.score) best = { score, x, y, a, r };
        if (score === 0) break;
      }
      lab.move(best.x, best.y, best.a);
      obstacles.push({ ...best.r, own: '__label' });
      return { ok: best.score === 0, box: best.r };
    };

    // A person standing with feet at (x, feetY), h tall: an ink silhouette unless the style draws its own.
    k.figure = (x, feetY, h, pose = 'stand', o = {}) => {
      if (S.figure) return S.figure(k, x, feetY, h, pose, o);
      const g = el('g', { 'data-figure': pose }, where(o.layer || 'shapes'));
      const fct = o.facing === -1 ? -1 : 1; const c = o.tone === 'acc' ? pal.acc : pal.ink;
      const X = (dx) => x + dx * fct * h; const Y = (dy) => feetY - dy * h;
      const p = pen(seed + ':fig:' + x.toFixed(0), wob);
      el('path', { d: p.circle(X(0.01), Y(0.885), h * 0.095, 0.4), fill: c }, g);
      const torso = [[X(-0.12), Y(0.75)], [X(0.12), Y(0.75)], [X(0.09), Y(0.43)], [X(-0.09), Y(0.43)]];
      el('path', { d: p.poly(torso, true, 0.4), fill: c, stroke: c, 'stroke-width': h * 0.05, 'stroke-linejoin': 'round' }, g);
      const limb = (pts, wd) => el('path', { d: p.curve(pts, 0.3), fill: 'none', stroke: c, 'stroke-width': wd, ...cap }, g);
      const lw = h * 0.085, aw = h * 0.065;
      if (pose === 'walk') { limb([[X(-0.04), Y(0.45)], [X(-0.12), Y(0.22)], [X(-0.2), Y(0.02)]], lw); limb([[X(0.04), Y(0.45)], [X(0.1), Y(0.22)], [X(0.2), Y(0.02)]], lw); }
      else { limb([[X(-0.05), Y(0.45)], [X(-0.06), Y(0.22)], [X(-0.07), Y(0.02)]], lw); limb([[X(0.05), Y(0.45)], [X(0.06), Y(0.22)], [X(0.07), Y(0.02)]], lw); }
      const back = [[X(-0.11), Y(0.72)], [X(-0.15), Y(0.58)], [X(-0.14), Y(0.44)]];
      if (pose === 'point') { limb(back, aw); limb([[X(0.11), Y(0.72)], [X(0.26), Y(0.74)], [X(0.4), Y(0.77)]], aw); }
      else if (pose === 'wave') { limb(back, aw); limb([[X(0.11), Y(0.72)], [X(0.2), Y(0.86)], [X(0.22), Y(1.0)]], aw); }
      else if (pose === 'think') { limb(back, aw); limb([[X(0.11), Y(0.71)], [X(0.16), Y(0.6)], [X(0.07), Y(0.8)]], aw); }
      else if (pose === 'walk') { limb([[X(-0.11), Y(0.72)], [X(-0.2), Y(0.58)], [X(-0.24), Y(0.46)]], aw); limb([[X(0.11), Y(0.72)], [X(0.19), Y(0.6)], [X(0.25), Y(0.5)]], aw); }
      else { limb(back, aw); limb([[X(0.11), Y(0.72)], [X(0.15), Y(0.58)], [X(0.14), Y(0.44)]], aw); }
      return g;
    };

    // The ground and the viewBox height. Default: Ammer's pale grid of dots, fading out towards the top.
    k.finish = (h) => {
      H = Math.max(220, Math.min(360, Math.ceil(h || H)));
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      if (svg.firstChild !== defs) svg.insertBefore(defs, svg.firstChild);
      layers.ground.innerHTML = '';
      if (S.ground) { S.ground(k, H, layers.ground); return H; }
      const pat = el('pattern', { id: id('dots'), width: 14, height: 14, patternUnits: 'userSpaceOnUse' }, defs);
      el('circle', { cx: 7, cy: 7, r: 1.25, fill: pal.dot }, pat);
      const lg = el('linearGradient', { id: id('dg'), x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      el('stop', { offset: 0, 'stop-color': '#777' }, lg); el('stop', { offset: 0.55, 'stop-color': '#fff' }, lg); el('stop', { offset: 1, 'stop-color': '#fff' }, lg);
      const m = el('mask', { id: id('dm'), maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H }, defs);
      el('rect', { x: 0, y: 0, width: W, height: H, fill: `url(#${id('dg')})` }, m);
      el('rect', { x: 0, y: 0, width: W, height: H, fill: pal.paper, 'data-bg': '1' }, layers.ground);
      el('rect', { x: 0, y: 0, width: W, height: H, fill: `url(#${id('dots')})`, mask: `url(#${id('dm')})`, 'data-bg': '1' }, layers.ground);
      return H;
    };

    // ---------------------------------------------------------------- helpers for live-code programs (round 6)
    // k.label(target, text, o): a label beside its piece. target is a part (or a box); sides o.sides (default right, left,
    // above, below); size o.size 15, o.maxW 130, o.lines 2. If the free spot is more than o.lead (14) units from the piece,
    // a thin leader line joins them. The label gets .swipe (the style's highlight) and .lead (the leader, or null).
    k.label = (target, str, o = {}) => {
      allParts.forEach((p) => { if (!p.blocked) k.blockPart(p); });   // every shape drawn so far is an obstacle
      const box = target && target.bbox ? target.bbox() : target; const own = target && target.id;
      const lab = k.text('labels', str, { size: o.size || 15, maxW: o.maxW || 130, lines: o.lines || 2, min: 14, own: own || undefined });
      const res = k.place(lab, box, o.inside ? ['inside'] : o.sides || ['right', 'left', 'above', 'below'], o.gap === undefined ? 6 : o.gap, own, { slide: true });
      if (!res.ok && !o.inside && target && target.kind === 'fill' && box.width > lab.box().width + 8 && box.height > lab.height + 6) k.place(lab, box, ['inside'], 0, own, { slide: true });
      const lb = lab.box();
      const nx = clamp(lb.x + lb.width / 2, box.x, box.x + box.width), ny = clamp(lb.y + lb.height / 2, box.y, box.y + box.height);
      const mx = clamp(nx, lb.x - 2, lb.x + lb.width + 2), my = clamp(ny, lb.y - 2, lb.y + lb.height + 2);
      lab.lead = el('path', { d: '', fill: 'none', stroke: pal.ink2, 'stroke-width': 1.2, 'stroke-linecap': 'round', 'stroke-dasharray': '2 3', opacity: 0.8 }, layers.back);
      let inner = null; let cur = 0;
      const sync = () => {   // the leader and the highlight follow the label wherever it is now
        const b = lab.box();
        const px = clamp(b.x + b.width / 2, box.x, box.x + box.width), py = clamp(b.y + b.height / 2, box.y, box.y + box.height);
        const qx = clamp(px, b.x - 2, b.x + b.width + 2), qy = clamp(py, b.y - 2, b.y + b.height + 2);
        lab.lead.setAttribute('d', !o.inside && Math.hypot(px - qx, py - qy) > (o.lead === undefined ? 14 : o.lead) ? `M${f1(qx)} ${f1(qy)}L${f1(px)} ${f1(py)}` : '');
        if (inner) inner.el.remove();
        inner = k.swipe(b); inner.set(cur);
      };
      void nx; void ny; void mx; void my;
      const move = lab.move;
      lab.move = (x, y, anchor) => { move(x, y, anchor); if (inner) sync(); return lab; };
      lab.swipe = { get el() { return inner.el; }, set(v) { cur = v; inner.set(v); } };
      sync();
      return lab;
    };
    // k.follow(state, items): the standard way to follow the reader. items in reading order: { id, part | parts: [..], label }.
    // Item i is reached as MIX.reached(state, items.length) passes i; the lit item (or, when nothing is lit, the newest reached)
    // gets focus 1: its parts take the accent, its label the accent tone and its highlight. Returns [{ level, focus }].
    k.follow = (state, items) => {
      const n = items.length; const r = reached(state, n); const lit = (state && state.lit) || [];
      const litHere = items.some((it) => lit.includes(it.id));
      const cur = litHere ? -1 : Math.ceil(r - 1e-6) - 1;
      return items.map((it, i) => {
        const level = clamp(r - i); const focus = (litHere ? lit.includes(it.id) : i === cur) ? 1 : 0;
        (it.parts || (it.part ? [it.part] : [])).forEach((p) => p.set(level, focus));
        if (it.label) { it.label.tone(focus && level > 0.3 ? 'acc' : level > 0.5 ? 'ink' : 'faint'); if (it.label.swipe) it.label.swipe.set(focus * level); if (it.label.lead) it.label.lead.setAttribute('opacity', (0.25 + 0.6 * level).toFixed(2)); }
        return { level, focus };
      });
    };
    // k.drag(box, fn) / k.tap(box, fn): a touch target over box (grown to at least 44 x 44). drag calls fn({ x, y, u, v }, phase)
    // with phase 'start' | 'move' | 'end' and u, v from 0 to 1 across the box; tap calls fn({ x, y }). Returns { el, held() }.
    const target = (box) => {
      const w = Math.max(44, box.width), h = Math.max(44, box.height);
      return el('rect', { x: f1(box.x - (w - box.width) / 2), y: f1(box.y - (h - box.height) / 2), width: f1(w), height: f1(h), fill: 'transparent', 'data-touch': '1', style: 'cursor:pointer;touch-action:none' }, layers.top);
    };
    const local = (e) => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
    k.drag = (box, fn) => {
      const r = target(box); let down = false;
      const at = (e) => { const q = local(e); return { x: q.x, y: q.y, u: clamp((q.x - box.x) / (box.width || 1)), v: clamp((q.y - box.y) / (box.height || 1)) }; };
      r.addEventListener('pointerdown', (e) => { down = true; try { r.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } fn(at(e), 'start'); });
      r.addEventListener('pointermove', (e) => { if (down) fn(at(e), 'move'); });
      const up = (e) => { if (!down) return; down = false; fn(at(e), 'end'); };
      r.addEventListener('pointerup', up); r.addEventListener('pointercancel', up);
      return { el: r, held: () => down };
    };
    k.tap = (box, fn) => { const r = target(box); r.addEventListener('click', (e) => { const q = local(e); fn({ x: q.x, y: q.y }); }); return { el: r, held: () => false }; };
    // k.animate(fn): calls fn(seconds since start) every frame while it returns true. k.animate(null) stops it.
    let raf = 0;
    k.animate = (fn) => {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (!fn) return; const t0 = performance.now();
      const step = (now) => { raf = fn((now - t0) / 1000) ? requestAnimationFrame(step) : 0; };
      raf = requestAnimationFrame(step);
    };

    k.audit = () => {
      const faults = [];
      const vis = (e) => { for (let n = e; n && n !== svg; n = n.parentNode) { const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.15) return false; } return true; };
      const texts = [...svg.querySelectorAll('text')].filter((t) => t.textContent.trim() && vis(t));
      const boxes = texts.map((t) => { const b = t.getBBox(); return { t, x: b.x, y: b.y, width: b.width, height: b.height }; });
      boxes.forEach((a, i) => {
        const name = a.t.textContent.slice(0, 36);
        if (a.x < -1 || a.y < -1 || a.x + a.width > W + 1 || a.y + a.height > H + 1) faults.push(`outside: "${name}"`);
        const fs = parseFloat(a.t.getAttribute('font-size') || getComputedStyle(a.t).fontSize);
        if (fs < 11 || (fs < 13 && !a.t.hasAttribute('data-small'))) faults.push(`small: "${name}" ${fs}px`);
        for (let j = i + 1; j < boxes.length; j++) if (overlap(a, boxes[j]) > 6) faults.push(`text/text: "${name}" x "${boxes[j].t.textContent.slice(0, 36)}"`);
      });
      return faults;
    };
    return k;
  };

  style({ id: 'mix', name: 'Ink sketch', short: 'Ink sketch', accent: 'red',
    blurb: 'Round 5\'s mix: solid ink on a pale dotted ground with one accent, a hand-drawn line and handwritten words.', suits: ['any'] });

  const KIT = { NS, el, start, style, styles: () => ORDER.map((i) => STYLES[i]), styleOf, DEFAULTS, basePart,
    palette, pen, font, fontFamilies, reached, isLit, clamp, lerp, ease, ramp, hash, rng, catmull, ACCENTS };
  window.KIT = KIT; window.MIX = KIT;
})();
// ---- END KIT ------------------------------------------------------------------------------------------------------------
// The runner. It is the only code here that is not the prototype's. It talks to the page that framed it (and to no one else) by
// postMessage, builds the pen, runs the program the page sends, and reports a few facts back: its size, a line of status, an error,
// and that it is ready. Every value it gets from the page is checked again here (the page is not hostile, but the frame treats what it
// is sent as data, never as code, except `program`, which is the one thing it exists to run).
(() => {
  'use strict';
  const MAX_PROGRAM = 16000;
  const MAX_FONT_BYTES = 700 * 1024;
  const FONT_WAIT_MS = 2500;
  const host = window.parent;
  const post = (message) => {
    try { host.postMessage(message, '*'); } catch (error) { /* nobody to tell */ }
  };

  let started = false;
  let hidden = document.visibilityState === 'hidden';
  let handler = null;
  let finished = false;
  let errors = 0;

  const fail = (error, line) => {
    if (errors >= 3) return;
    errors += 1;
    let at = line || 0;
    const stack = error && error.stack ? String(error.stack) : '';
    if (!at) {
      // `new Function` puts two lines of its own above the program; the first line of the program is line 3 of the text.
      const found = /<anonymous>:(\d+):\d+/.exec(stack);
      if (found) at = Number(found[1]) - 2;
    }
    const text = String((error && error.message) || error).slice(0, 200);
    post({ type: 'ks-error', message: (text + (at > 0 ? ' (program line ' + at + ')' : '')).slice(0, 240) });
  };
  window.addEventListener('error', (event) => fail(event.error || event.message, 0));
  window.addEventListener('unhandledrejection', (event) => fail(event.reason, 0));

  // What the page sends as the reader's place: numbers, a few ids, a boolean. A value of the wrong kind becomes "none", so a
  // program only ever sees what the prototype's page gave it (`beat`, `t`, `beats`, `upTo`, `upToNext`, `lit`, `reduced`).
  const count = (value, max) => (Number.isFinite(value) ? Math.max(0, Math.min(max, Math.round(value))) : 0);
  const maybe = (value) => (Number.isFinite(value) ? Math.max(0, Math.min(1000, value)) : undefined);
  const cleanState = (state) => {
    const s = state && typeof state === 'object' ? state : {};
    return {
      beat: count(s.beat, 1000),
      t: Number.isFinite(s.t) ? Math.max(0, Math.min(1, s.t)) : 0,
      beats: count(s.beats, 1000),
      upTo: maybe(s.upTo),
      upToNext: maybe(s.upToNext),
      lit: Array.isArray(s.lit) ? s.lit.slice(0, 64).filter((id) => typeof id === 'string' && id.length <= 80) : [],
      reduced: s.reduced === true,
    };
  };

  // Fonts arrive as bytes (the page owns the files) and are loaded here; nothing is requested from anywhere. A face that does not
  // load leaves the pen's fallback fonts, which the program draws with just the same.
  const loadFonts = async (fonts) => {
    if (!Array.isArray(fonts) || typeof FontFace !== 'function') return;
    const faces = [];
    for (const font of fonts.slice(0, 6)) {
      if (!font || typeof font.family !== 'string' || font.family.length > 40) continue;
      if (!(font.data instanceof ArrayBuffer) || font.data.byteLength > MAX_FONT_BYTES) continue;
      const weight = typeof font.weight === 'number' || typeof font.weight === 'string' ? String(font.weight).slice(0, 12) : '400';
      try { faces.push(new FontFace(font.family, font.data, { weight, style: 'normal', display: 'block' })); } catch (error) { /* skip it */ }
    }
    await Promise.race([
      Promise.all(faces.map((face) => face.load().then(() => document.fonts.add(face)).catch(() => undefined))),
      new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
    ]);
  };

  // The animation guard: a program's `kit.animate` loop runs only while the frame is on screen and the tab is shown. A hidden frame
  // stops its loop at the next frame and picks it up again, with its clock where it was, when it is shown again.
  let animation = null;
  let elapsed = 0;
  let looping = false;
  const guardAnimation = (kit) => {
    const raw = kit.animate;
    const loop = () => {
      if (!animation || hidden || looping) return;
      looping = true;
      const base = elapsed;
      raw((seconds) => {
        elapsed = base + seconds;
        const keepGoing = animation ? animation(elapsed) : false;
        if (!keepGoing) animation = null;
        if (!keepGoing || hidden) looping = false;
        return keepGoing && !hidden;
      });
    };
    kit.animate = (fn) => {
      raw(null);
      looping = false;
      animation = typeof fn === 'function' ? fn : null;
      elapsed = 0;
      loop();
    };
    return loop;
  };

  // A program's handlers (a drag, a tap, an animation step) are its own code, called by the pen. Chromium reports an error thrown in them
  // as a bare "Script error." (the program was made by `new Function` in a frame of opaque origin), so they are called through a guard that
  // reports the real message and the line. Nothing else about the calls changes.
  const guarded = (fn) =>
    typeof fn !== 'function'
      ? fn
      : (...args) => {
          try { return fn(...args); } catch (error) { fail(error); return false; }
        };
  const guardHandlers = (kit) => {
    const { drag, tap, animate } = kit;
    kit.drag = (box, fn) => drag(box, guarded(fn));
    kit.tap = (box, fn) => tap(box, guarded(fn));
    kit.animate = (fn) => animate(guarded(fn));
  };

  const start = async (init) => {
    const program = typeof init.program === 'string' ? init.program : '';
    if (program === '' || program.length > MAX_PROGRAM) return fail(new Error('the program is empty or too long'));
    const dark = init.dark === true;
    const seed = typeof init.seed === 'string' ? init.seed.slice(0, 80) : 'live';
    await loadFonts(init.fonts);
    const svg = document.getElementById('s');
    const kit = MIX.start(svg, { style: 'mix', dark, accent: undefined, seed, H: 300 });
    document.documentElement.style.background = kit.pal.paper;
    document.body.style.background = kit.pal.paper;
    const finish = kit.finish;
    kit.finish = (height) => {
      const H = finish(height);
      finished = true;
      post({ type: 'ks-size', h: H });
      return H;
    };
    const resume = guardAnimation(kit);
    guardHandlers(kit);
    window.addEventListener('ks-resume', resume);
    let lastNow = '';
    const onState = (fn) => { handler = typeof fn === 'function' ? fn : null; };
    const setNow = (text) => {
      const line = String(text).slice(0, 140);
      if (line === lastNow) return;
      lastNow = line;
      post({ type: 'ks-now', text: line });
    };
    try {
      // The program is the one thing this frame runs as code; it sees exactly these five names (the prototype's `look-live.js`).
      new Function('svg', 'kit', 'MIX', 'onState', 'setNow', program)(svg, kit, MIX, onState, setNow);
    } catch (error) {
      fail(error);
      return;
    }
    if (!finished) kit.finish(300);
    post({ type: 'ks-ready' });
  };

  window.addEventListener('message', (event) => {
    // Only the page that framed this one is listened to, and only for these three kinds of message.
    if (event.source !== host) return;
    const message = event.data;
    if (!message || typeof message !== 'object') return;
    if (message.type === 'ks-init') {
      if (started) return;
      started = true;
      start(message).catch((error) => fail(error));
    } else if (message.type === 'ks-state') {
      if (!handler) return;
      try { handler(cleanState(message.state)); } catch (error) { fail(error); }
    } else if (message.type === 'ks-visible') {
      const was = hidden;
      hidden = message.visible !== true;
      if (was && !hidden) window.dispatchEvent(new Event('ks-resume'));
    }
  });
  document.addEventListener('visibilitychange', () => {
    const was = hidden;
    hidden = document.visibilityState === 'hidden';
    if (was && !hidden) window.dispatchEvent(new Event('ks-resume'));
  });

  post({ type: 'ks-hello', kitVersion: KIT_VERSION });
})();
