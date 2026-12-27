/* Dry Season land: the pans at every hour. The sky's colours through a night, and the silhouettes that
 * stand on the horizon (baobabs, acacias, elephants), all drawn in code.
 * The 3D hero (scene3d.js) and the header of every other screen share it, so the app is one place.
 * hours() and skyAt() are pure and tested in Node. Browser: window.DryLand. Node: module.exports.
 */
(function (root) {
  'use strict';

  // Five colours from the top of the sky down to the horizon, at moments of the night.
  // p runs from 0 (your first drink, the sun going down) to 1 (you are clear, the sun coming up).
  const HOURS = [
    { p: 0, sky: ['#121A3C', '#3B2C60', '#A3476A', '#EE7B42', '#FFC56B'], stars: 0.25 },
    { p: 0.14, sky: ['#0C1332', '#2B2658', '#7D3D6B', '#D8623F', '#F7A24F'], stars: 0.6 },
    { p: 0.36, sky: ['#060B1E', '#0D1738', '#182A54', '#2E4775', '#5F7C9E'], stars: 1 },
    { p: 0.68, sky: ['#060B1E', '#0E193C', '#1C2F5C', '#3A5282', '#7288A6'], stars: 1 },
    { p: 0.86, sky: ['#0B1232', '#212C60', '#634D86', '#CD738B', '#F8AE88'], stars: 0.55 },
    { p: 1, sky: ['#1C2A5C', '#495590', '#BF7893', '#F6A56C', '#FFE1A0'], stars: 0 }
  ];
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase(); };
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const step = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };

  /** How far through the night you are: 0 at the first drink, 1 once clear. Unknown clear time: deep night. */
  function hourOf(start, clear, now) {
    if (clear === Infinity) return 0.5;
    if (!(clear > start)) return 0;
    return clamp((now - start) / (clear - start));
  }

  /** The sky at p: five colours, how bright the stars are, and how high the sun and moon stand in degrees. */
  function skyAt(p) {
    p = clamp(Number.isFinite(p) ? p : 0);
    let i = 1; while (i < HOURS.length - 1 && HOURS[i].p < p) i++;
    const a = HOURS[i - 1], b = HOURS[i], t = clamp((p - a.p) / (b.p - a.p));
    return {
      sky: a.sky.map((c, k) => mix(c, b.sky[k], t)),
      stars: a.stars + (b.stars - a.stars) * t,
      sun: p < 0.5 ? 1.5 - 9 * step(0, 0.24, p) : -7.5 + 9.3 * step(0.78, 1, p),
      moon: -4 + 7.4 * step(0.16, 0.45, p) - 7.4 * step(0.68, 0.88, p),
      night: step(0.12, 0.34, p) * (1 - step(0.7, 0.9, p))
    };
  }

  // ---------------------------------------------------------------- silhouettes, in the current fillStyle
  function seeded(s) { let r = s * 7919 % 2147483647 || 1; return () => (r = r * 16807 % 2147483647) / 2147483647; }

  function limb(g, x, y, a, len, w, depth, rnd, tips, spread) {
    const bend = (rnd() - 0.5) * 0.5, mx = x + Math.cos(a + bend) * len * 0.55, my = y - Math.sin(a + bend) * len * 0.55;
    const ex = x + Math.cos(a) * len, ey = y - Math.sin(a) * len, nx = Math.sin(a), ny = Math.cos(a), w2 = w * 0.55;
    g.beginPath(); g.moveTo(x - nx * w / 2, y - ny * w / 2); g.quadraticCurveTo(mx - nx * w * 0.4, my - ny * w * 0.4, ex - nx * w2 / 2, ey - ny * w2 / 2);
    g.lineTo(ex + nx * w2 / 2, ey + ny * w2 / 2); g.quadraticCurveTo(mx + nx * w * 0.4, my + ny * w * 0.4, x + nx * w / 2, y + ny * w / 2); g.fill();
    g.beginPath(); g.arc(ex, ey, w2 / 2, 0, 7); g.fill();
    if (depth <= 0) { tips.push([ex, ey]); return; }
    const n = depth > 2 ? 3 : 2;
    for (let i = 0; i < n; i++) limb(g, ex, ey, a + (i / (n - 1) - 0.5) * spread + (rnd() - 0.5) * 0.35, len * (0.62 + rnd() * 0.2), w2, depth - 1, rnd, tips, spread);
  }

  /** A baobab: a great bottle of a trunk and a crown of root-like branches. (x, y) is the foot, h the height. */
  function baobab(g, x, y, h, seed) {
    const rnd = seeded(seed || 3), w = h * 0.25, top = y - h * 0.5, tips = [];
    g.beginPath(); g.moveTo(x - w * 0.95, y);
    g.bezierCurveTo(x - w * 0.55, y - h * 0.05, x - w * 0.72, y - h * 0.3, x - w * 0.42, top);
    g.quadraticCurveTo(x, top - h * 0.07, x + w * 0.4, top);
    g.bezierCurveTo(x + w * 0.7, y - h * 0.28, x + w * 0.55, y - h * 0.06, x + w * 1.0, y); g.closePath(); g.fill();
    [[2.75, 0.2, -0.36], [2.25, 0.21, -0.22], [1.72, 0.19, -0.05], [1.3, 0.21, 0.1], [0.85, 0.2, 0.25], [0.38, 0.19, 0.36]].forEach(([a, l, o]) =>
      limb(g, x + w * o, top + h * 0.025, a, h * l, w * 0.3, 3, rnd, tips, 1.25));
    tips.forEach(([tx, ty]) => { if (rnd() < 0.62) { g.beginPath(); g.ellipse(tx, ty, h * (0.014 + rnd() * 0.02), h * (0.009 + rnd() * 0.01), 0, 0, 7); g.fill(); } });
  }

  /** An umbrella acacia: a forked trunk under flat plates of leaves. */
  function acacia(g, x, y, h, seed) {
    const rnd = seeded(seed || 5), tips = [];
    limb(g, x, y + h * 0.02, 1.62, h * 0.4, h * 0.065, 0, rnd, [], 1);
    [2.35, 1.85, 1.3, 0.8].forEach((a) => limb(g, x - h * 0.018, y - h * 0.37, a, h * 0.27, h * 0.036, 2, rnd, tips, 0.8));
    const plate = (px, py, rx, ry) => { for (let i = 0; i < 90; i++) { const u = rnd() * 2 - 1; g.beginPath(); g.ellipse(px + u * rx, py - rnd() * ry * Math.sqrt(1 - u * u) * 1.6, h * (0.012 + rnd() * 0.026), h * (0.008 + rnd() * 0.013), 0, 0, 7); g.fill(); } };
    plate(x, y - h * 0.86, h * 0.5, h * 0.06); plate(x - h * 0.34, y - h * 0.74, h * 0.34, h * 0.045);
    plate(x + h * 0.38, y - h * 0.77, h * 0.34, h * 0.045); plate(x + h * 0.02, y - h * 0.8, h * 0.6, h * 0.04);
  }

  /** An elephant walking to the right. t is where it is in its stride, 0 to 1. */
  function elephant(g, x, y, h, t, calf) {
    g.save(); g.translate(x, y); g.scale(h, h);
    const leg = (hx, off, back) => {
      const s = Math.sin((t + off) * Math.PI * 2), lift = Math.max(0, Math.cos((t + off) * Math.PI * 2)) * 0.035;
      const kx = hx + s * 0.045 + (back ? -0.012 : 0.014), fx = hx + s * 0.095, w = 0.072;
      g.beginPath(); g.moveTo(hx - w * 1.15, -0.5); g.quadraticCurveTo(kx - w, -0.24, fx - w * 0.82, -lift);
      g.lineTo(fx + w * 0.9, -lift); g.quadraticCurveTo(kx + w * 0.85, -0.24, hx + w * 1.2, -0.5); g.closePath(); g.fill();
    };
    leg(-0.37, 0.05, true); leg(-0.23, 0.55, true); leg(0.17, 0.3); leg(0.31, 0.8);
    // back, rump and belly
    g.beginPath(); g.moveTo(-0.5, -0.42); g.bezierCurveTo(-0.58, -0.78, -0.42, -0.95, -0.2, -0.94);
    g.bezierCurveTo(-0.02, -0.9, 0.12, -1.0, 0.28, -0.97); g.bezierCurveTo(0.42, -0.9, 0.44, -0.6, 0.4, -0.42);
    g.bezierCurveTo(0.25, -0.33, -0.2, -0.29, -0.45, -0.38); g.fill();
    // head
    const nod = Math.sin(t * Math.PI * 4) * 0.008;
    g.beginPath(); g.moveTo(0.26, -0.95 + nod); g.bezierCurveTo(0.4, -1.07 + nod, 0.56, -1.0 + nod, 0.6, -0.84 + nod);
    // trunk, swinging a little
    const sw = Math.sin(t * Math.PI * 2) * 0.05;
    g.bezierCurveTo(0.64, -0.68, 0.655, -0.45, 0.65 + sw * 0.6, -0.2); g.quadraticCurveTo(0.645 + sw, -0.08, 0.72 + sw, -0.075);
    g.quadraticCurveTo(0.71 + sw, -0.035, 0.65 + sw, -0.04); g.quadraticCurveTo(0.575 + sw, -0.05, 0.585 + sw * 0.6, -0.2);
    g.bezierCurveTo(0.58, -0.42, 0.55, -0.55, 0.47, -0.6); g.bezierCurveTo(0.4, -0.55, 0.3, -0.5, 0.26, -0.6); g.closePath(); g.fill();
    if (!calf) { g.beginPath(); g.moveTo(0.5, -0.62); g.quadraticCurveTo(0.62, -0.46, 0.79, -0.5); g.quadraticCurveTo(0.63, -0.4, 0.47, -0.55); g.fill(); }
    // tail
    g.beginPath(); g.moveTo(-0.47, -0.66); g.quadraticCurveTo(-0.6 - sw * 0.4, -0.5, -0.56 - sw, -0.31); g.lineTo(-0.6 - sw, -0.25); g.quadraticCurveTo(-0.655 - sw * 0.4, -0.5, -0.47, -0.82); g.fill();
    // the ear is cut lighter so the head reads at a glance
    g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 0.28; g.lineWidth = 0.018; g.strokeStyle = '#000';
    g.beginPath(); g.moveTo(0.36, -0.9 + nod); g.bezierCurveTo(0.14, -0.96, 0.12, -0.66, 0.24, -0.5); g.quadraticCurveTo(0.33, -0.56, 0.38, -0.68); g.stroke();
    g.restore();
  }

  /** A low, uneven line of bush along the bottom of a strip w wide. */
  function bush(g, w, y, amp, seed) {
    const rnd = seeded(seed);
    for (let x = -10; x < w + 10; x += amp * 0.5) {
      const n = 0.5 + 0.5 * Math.sin(x * 0.011 + seed) * Math.sin(x * 0.0047 + seed * 2);
      g.beginPath(); g.ellipse(x, y, amp * (0.5 + rnd() * 0.6), amp * (0.2 + n * rnd() * 0.95), 0, 0, 7); g.fill();
    }
  }

  // ---------------------------------------------------------------- the header of a screen
  /**
   * Paint a still of the pans at hour p. o: { p, trees: [[kind, x 0..1, height in px, seed]], herd: x 0..1, sunX }.
   * The land stands on still water that mirrors it.
   */
  function panorama(canvas, o) {
    const W = Math.max(1, canvas.clientWidth), H = Math.max(1, canvas.clientHeight), r = Math.min(3, Math.max(2, root.devicePixelRatio || 1));
    canvas.width = Math.round(W * r); canvas.height = Math.round(H * r);
    const top = document.createElement('canvas'), hz = Math.round(H * 0.76); top.width = canvas.width; top.height = Math.round(hz * r);
    const g = top.getContext('2d'), s = skyAt(o.p), rnd = seeded(o.seed || 11);
    g.scale(r, r);
    const sky = g.createLinearGradient(0, 0, 0, hz);
    [0, 0.34, 0.63, 0.86, 1].forEach((k, i) => sky.addColorStop(k, s.sky[i])); g.fillStyle = sky; g.fillRect(0, 0, W, hz);
    for (let i = 0; i < 90; i++) { g.globalAlpha = s.stars * (0.15 + rnd() * 0.8) * (1 - i / 140); g.fillStyle = '#FFF4DF'; g.beginPath(); g.arc(rnd() * W, rnd() * rnd() * hz * 0.85, 0.35 + rnd() * 0.75, 0, 7); g.fill(); }
    g.globalAlpha = 1;
    const sx = W * (o.sunX || 0.72), moon = s.moon > -1, sy = moon ? hz * 0.46 : hz - 5, R = moon ? 15 : 24;
    const glow = g.createRadialGradient(sx, sy, 0, sx, sy, moon ? 110 : 190);
    glow.addColorStop(0, moon ? 'rgba(214,226,255,.42)' : 'rgba(255,222,150,.85)'); glow.addColorStop(0.3, moon ? 'rgba(170,196,240,.14)' : 'rgba(255,160,80,.32)'); glow.addColorStop(1, 'rgba(255,140,80,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, hz);
    g.fillStyle = moon ? '#F4EFE2' : '#FFF0C8'; g.beginPath(); g.arc(sx, sy, R, 0, 7); g.fill();
    if (moon) { g.fillStyle = 'rgba(150,160,185,.3)'; [[-5, -3, 4], [4, 4, 3], [3, -6, 2.4], [-3, 6, 2]].forEach(([a, b, c]) => { g.beginPath(); g.arc(sx + a, sy + b, c, 0, 7); g.fill(); }); }
    g.fillStyle = mix(s.sky[3], '#0A0F1E', 0.55); bush(g, W, hz + 3, 13, 4);
    g.fillStyle = mix(s.sky[3], '#070B17', 0.86); bush(g, W, hz + 2, 7, 9);
    (o.trees || []).forEach(([kind, x, h, seed]) => (kind === 'baobab' ? baobab : acacia)(g, W * x, hz + 1, h, seed));
    if (o.herd != null) {
      const herd = document.createElement('canvas'); herd.width = Math.round(150 * r); herd.height = Math.round(44 * r);
      const e = herd.getContext('2d'); e.scale(r, r); e.fillStyle = mix(s.sky[3], '#070B17', 0.9);
      elephant(e, 118, 42, 32, 0.1); elephant(e, 72, 42, 27, 0.45); elephant(e, 34, 42, 16, 0.8, true);
      g.drawImage(herd, W * o.herd, hz - 42, 150, 44);
    }
    const c = canvas.getContext('2d'); c.drawImage(top, 0, 0);
    // The mirror: the same picture upside down, in thin rows that wander the further they are from the shore
    const rows = canvas.height - top.height;
    for (let y = 0; y < rows; y += 2) {
      const k = y / rows, off = Math.sin(y * 0.23 + Math.sin(y * 0.07) * 3) * k * 2.4 * r;
      c.drawImage(top, 0, Math.max(0, top.height - y - 2), top.width, 2, off, top.height + y, top.width, 2.5);
    }
    const dark = c.createLinearGradient(0, top.height, 0, canvas.height); dark.addColorStop(0, 'rgba(8,12,26,.12)'); dark.addColorStop(1, 'rgba(8,12,26,.62)');
    c.fillStyle = dark; c.fillRect(0, top.height, canvas.width, rows);
  }

  const api = { HOURS, hourOf, skyAt, mix, step, baobab, acacia, elephant, bush, panorama };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DryLand = api;
})(typeof self !== 'undefined' ? self : this);
