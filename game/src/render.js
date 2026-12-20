// Second Watch renderer: a chase view over a night archipelago, drawn
// entirely with canvas paths. No images, no fonts beyond the system
// stack, no network. The dispatch chart is always on screen because
// the chart IS the game: two stretchers, fourteen clocks, one front.

import { ATOLLS, PLANE, NIGHT_MINUTES, distNm } from './data.js';
import { clockLabel, gateFor, turbulenceAt, angleDiff, headingTo } from './sim.js';

const W = 1280;
const H = 720;
const DEG = Math.PI / 180;

// Visual tokens: midnight sea, sodium runway light, stretcher red,
// chart phosphor. Four colours carry the whole night.
const INK = {
  seaDeep: '#06121f', seaLit: '#0d2a3d', skyTop: '#040914', skyLow: '#12263f',
  sodium: '#ffb454', phosphor: '#7fe3c0', stretcher: '#ff5a4e',
  paper: '#e8f2ec', dim: '#8fb4a6', panel: 'rgba(5,16,24,0.82)',
  panelEdge: 'rgba(127,227,192,0.35)',
};

function hash(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function lerp(a, b, t) { return a + (b - a) * t; }

function mixColor(c1, c2, t) {
  const p = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const a = p(c1); const b = p(c2);
  return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`;
}

// 0 = deep night, 1 = dawn. The last hour of the watch lightens.
export function dawnAmount(s) {
  return Math.max(0, Math.min(1, (s.minute - (NIGHT_MINUTES - 78)) / 78));
}

function project(s, x, y, altFt = 0) {
  const p = s.plane;
  const dx = x - p.x;
  const dy = y - p.y;
  const sin = Math.sin(p.heading * DEG);
  const cos = Math.cos(p.heading * DEG);
  const fwd = dx * sin + dy * cos;
  const right = dx * cos - dy * sin;
  if (fwd < 0.25) return null;
  const focal = 640;
  const horizon = H * 0.42 + p.bank * 46 - Math.max(-90, Math.min(90, p.vsFpm * 0.045));
  const camAlt = p.altFt + 150;
  return {
    x: W / 2 + (right / fwd) * focal,
    y: horizon + ((camAlt - altFt) / (fwd * 6076)) * focal * 2.1,
    fwd,
    scale: focal / fwd,
  };
}

function drawSky(ctx, s, t) {
  const dawn = dawnAmount(s);
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.55);
  grad.addColorStop(0, mixColor(INK.skyTop, '#2c4a72', dawn));
  grad.addColorStop(1, mixColor(INK.skyLow, '#e8905a', dawn * dawn));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H * 0.58);
  // stars, thinning as dawn comes up
  ctx.fillStyle = '#dfeeff';
  for (let i = 0; i < 190; i++) {
    const x = hash(i) * W;
    const y = hash(i + 500) * H * 0.46;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.7 + i));
    ctx.globalAlpha = (1 - dawn) * 0.75 * tw;
    ctx.fillRect(x, y, hash(i + 900) > 0.92 ? 2.4 : 1.3, 1.3);
  }
  ctx.globalAlpha = 1;
  // moon, low and to port, with a halo the sea answers
  const mx = W * 0.21; const my = H * 0.17;
  const halo = ctx.createRadialGradient(mx, my, 4, mx, my, 120);
  halo.addColorStop(0, `rgba(230,240,255,${0.5 * (1 - dawn * 0.7)})`);
  halo.addColorStop(1, 'rgba(230,240,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(mx - 130, my - 130, 260, 260);
  ctx.fillStyle = mixColor('#e9f1ff', '#ffd9a8', dawn);
  ctx.beginPath(); ctx.arc(mx, my, 21, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(160,175,195,0.5)';
  for (const [ox, oy, r] of [[-7, -4, 4.4], [6, 7, 3.4], [9, -8, 2.6], [-2, 11, 2.2]]) {
    ctx.beginPath(); ctx.arc(mx + ox, my + oy, r, 0, Math.PI * 2); ctx.fill();
  }
  if (dawn > 0.05) { // sun shouldering over the horizon line
    const sx = W * 0.78; const sy = H * 0.42 - dawn * 46;
    const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, 240);
    glow.addColorStop(0, `rgba(255,170,90,${0.55 * dawn})`);
    glow.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 250, sy - 250, 500, 500);
  }
}

function drawSea(ctx, s, t) {
  const dawn = dawnAmount(s);
  const horizon = H * 0.42 + s.plane.bank * 46;
  const grad = ctx.createLinearGradient(0, horizon, 0, H);
  grad.addColorStop(0, mixColor(INK.seaLit, '#3d6a86', dawn));
  grad.addColorStop(1, mixColor(INK.seaDeep, '#16324a', dawn));
  ctx.fillStyle = grad;
  ctx.fillRect(0, horizon - 2, W, H - horizon + 2);
  // moon glitter and whitecaps, denser where the front is chewing
  const turb = s.plane.turbulence;
  for (let i = 0; i < 260; i++) {
    const seed = i * 3.7 + Math.floor(t * 2 + hash(i) * 4);
    const x = hash(seed) * W;
    const y = horizon + Math.pow(hash(seed + 40), 1.6) * (H - horizon);
    const len = 3 + (y - horizon) * 0.05;
    const nearMoon = Math.max(0, 1 - Math.abs(x - W * 0.21) / 260);
    ctx.strokeStyle = `rgba(200,228,255,${0.05 + nearMoon * 0.3 + turb * 0.12})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.stroke();
  }
}

function islandShape(idx) {
  // Deterministic blob per atoll: same island every night, every frame.
  const pts = [];
  const n = 11;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2;
    const r = 0.88 + hash(idx * 31 + i * 7) * 0.62;
    pts.push({ x: Math.cos(ang) * r * 1.3, y: Math.sin(ang) * r * 0.8 });
  }
  return pts;
}

function drawAtoll(ctx, s, idx, t) {
  const a = ATOLLS[idx];
  const centre = project(s, a.x, a.y, 0);
  if (!centre || centre.fwd > 62) return;
  const shape = islandShape(idx);
  const ring = shape.map((pt) => project(s, a.x + pt.x, a.y + pt.y, 0)).filter(Boolean);
  if (ring.length < 5) return;
  const dawn = dawnAmount(s);
  // reef shelf, beach, then scrub-dark interior
  for (const [grow, colour] of [[1.22, 'rgba(64,180,170,0.20)'], [1.06, mixColor('#8a7a52', '#c9b078', dawn)], [0.94, mixColor('#17382c', '#2e5c40', dawn)]]) {
    ctx.beginPath();
    ring.forEach((pt, i) => {
      const x = centre.x + (pt.x - centre.x) * grow;
      const y = centre.y + (pt.y - centre.y) * grow;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
  }
  // scrub and palm texture so the island is land, not a billiard table
  if (centre.fwd < 26) {
    for (let i = 0; i < 46; i++) {
      const tx = a.x + (hash(idx * 131 + i * 11) - 0.5) * 2.1;
      const ty = a.y + (hash(idx * 71 + i * 13) - 0.5) * 1.25;
      const pt = project(s, tx, ty, 18);
      if (!pt) continue;
      const r = Math.max(1.4, Math.min(7, pt.scale * 0.028));
      ctx.fillStyle = i % 5 === 0 ? 'rgba(46,110,72,0.85)' : 'rgba(24,66,46,0.8)';
      ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // village lights: sodium dots clustered off the strip
  const lights = Math.round(6 + a.pop / 260);
  for (let i = 0; i < lights; i++) {
    const lx = a.x + (hash(idx * 91 + i * 3) - 0.5) * 2.6;
    const ly = a.y + (hash(idx * 57 + i * 5) - 0.5) * 1.7;
    const pt = project(s, lx, ly, 26);
    if (!pt) continue;
    ctx.fillStyle = `rgba(255,180,84,${0.55 + 0.45 * Math.sin(t * 3 + i * 1.7)})`;
    const r = Math.max(1, Math.min(3.2, pt.scale * 0.012));
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2); ctx.fill();
  }
  drawRunway(ctx, s, idx, t);
  if (a.hospital) {
    const pt = project(s, a.x + 0.9, a.y + 0.55, 120);
    if (pt) {
      const r = Math.max(4, Math.min(15, pt.scale * 0.05));
      ctx.fillStyle = INK.stretcher;
      ctx.fillRect(pt.x - r * 0.32, pt.y - r, r * 0.64, r * 2);
      ctx.fillRect(pt.x - r, pt.y - r * 0.32, r * 2, r * 0.64);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(pt.x - r * 0.32, pt.y - r, r * 0.64, r * 2);
    }
  }
  // name tag, sized by distance, never shouting over the HUD
  if (centre.fwd < 34) {
    ctx.font = `600 ${Math.max(11, Math.min(19, centre.scale * 0.055))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(4,12,18,0.55)';
    const label = a.name.toUpperCase() + (a.hospital ? ' H' : '') + (a.fuel ? ' FUEL' : '');
    const w = ctx.measureText(label).width;
    ctx.fillRect(centre.x - w / 2 - 6, centre.y - centre.scale * 0.34 - 15, w + 12, 20);
    ctx.fillStyle = idx === s.course ? INK.sodium : INK.paper;
    ctx.fillText(label, centre.x, centre.y - centre.scale * 0.34);
  }
}

function drawRunway(ctx, s, idx, t) {
  const a = ATOLLS[idx];
  const dir = a.runway * DEG;
  const ux = Math.sin(dir); const uy = Math.cos(dir);
  const px = Math.cos(dir); const py = -Math.sin(dir);
  const halfLen = 0.62; const halfWid = 0.075;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([lu, lw]) =>
    project(s, a.x + ux * lu * halfLen + px * lw * halfWid, a.y + uy * lu * halfLen + py * lw * halfWid, 4));
  if (corners.some((c) => !c)) return;
  ctx.beginPath();
  corners.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
  ctx.closePath();
  ctx.fillStyle = '#232a30';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,242,236,0.5)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // centreline dashes + edge lights; the course strip burns brighter
  const isCourse = idx === s.course;
  for (let i = 0; i <= 8; i++) {
    const u = -halfLen + (i / 8) * halfLen * 2;
    const mid = project(s, a.x + ux * u, a.y + uy * u, 6);
    if (mid) {
      ctx.fillStyle = 'rgba(240,246,240,0.75)';
      ctx.fillRect(mid.x - 1.4, mid.y - 1, 2.8, 2);
    }
    for (const side of [-1, 1]) {
      const edge = project(s, a.x + ux * u + px * side * halfWid, a.y + uy * u + py * side * halfWid, 10);
      if (!edge) continue;
      ctx.fillStyle = isCourse ? INK.sodium : 'rgba(255,200,120,0.65)';
      const r = Math.max(1.1, Math.min(4.4, edge.scale * 0.016));
      ctx.beginPath(); ctx.arc(edge.x, edge.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // PAPI: two red two white on the glide, all red when you are low
  if (isCourse) {
    const gate = gateFor(s, idx);
    const ideal = 150 + 340 * gate.dist;
    const high = s.plane.altFt > ideal + 90;
    const low = s.plane.altFt < ideal - 90;
    for (let i = 0; i < 4; i++) {
      const pt = project(s, a.x + px * (0.16 + i * 0.045), a.y + py * (0.16 + i * 0.045), 14);
      if (!pt) continue;
      const white = high ? true : low ? false : i < 2;
      ctx.fillStyle = white ? '#ffffff' : INK.stretcher;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, Math.max(2, Math.min(6, pt.scale * 0.02)), 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawFront(ctx, s, t) {
  // The squall wall: a dark diagonal band with rain teeth.
  const pts = [];
  for (let y = -62; y <= 62; y += 6) {
    const x = -78 + s.minute * s.frontSpeed + y * 0.32;
    const pt = project(s, x, y, 2600);
    if (pt && pt.fwd < 70) pts.push(pt);
  }
  if (pts.length < 2) return;
  ctx.beginPath();
  pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
  ctx.strokeStyle = 'rgba(10,18,30,0.34)';
  ctx.lineWidth = 52;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(140,180,220,0.14)';
  ctx.lineWidth = 18;
  ctx.stroke();
  if (s.plane.turbulence > 0.3) { // rain streaks across the windscreen
    ctx.strokeStyle = `rgba(190,220,255,${0.16 + s.plane.turbulence * 0.3})`;
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 130; i++) {
      const x = hash(i * 13 + Math.floor(t * 14)) * W;
      const y = hash(i * 29 + Math.floor(t * 14)) * H;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 7, y + 22); ctx.stroke();
    }
  }
}

function drawCallsAndDrops(ctx, s, t) {
  for (const c of s.calls) {
    if (c.state !== 'open') continue;
    const a = ATOLLS[c.atoll];
    const pt = project(s, a.x, a.y, 420);
    if (!pt || pt.fwd > 55) continue;
    const pulse = 1 + 0.18 * Math.sin(t * 5 + c.id);
    const r = Math.max(7, Math.min(22, pt.scale * 0.07)) * pulse;
    ctx.strokeStyle = c.left < 32 ? INK.stretcher : INK.sodium;
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = c.left < 32 ? INK.stretcher : INK.sodium;
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${c.name} ${Math.ceil(c.left)}m`, pt.x, pt.y - r - 6);
  }
  for (const d of s.drops) {
    if (d.state !== 'open') continue;
    const mid = (d.altLo + d.altHi) / 2;
    const pt = project(s, d.x, d.y, mid);
    if (!pt || pt.fwd > 55) continue;
    const r = Math.max(10, Math.min(64, pt.scale * 0.24));
    ctx.strokeStyle = INK.phosphor;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(pt.x, pt.y, r, r * 0.62, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(127,227,192,0.4)';
    ctx.beginPath(); ctx.ellipse(pt.x, pt.y, r * 1.35, r * 0.84, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = INK.phosphor;
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`DROP ${d.altLo}–${d.altHi}ft`, pt.x, pt.y - r * 0.62 - 8);
  }
  // course bracket
  let target = null;
  if (s.course >= 0) target = { x: ATOLLS[s.course].x, y: ATOLLS[s.course].y, alt: 200 };
  else if (s.courseDrop >= 0 && s.drops[s.courseDrop]) {
    const d = s.drops[s.courseDrop];
    target = { x: d.x, y: d.y, alt: (d.altLo + d.altHi) / 2 };
  }
  if (target) {
    const pt = project(s, target.x, target.y, target.alt);
    const dist = distNm(s.plane.x, s.plane.y, target.x, target.y);
    if (pt) {
      ctx.strokeStyle = INK.sodium;
      ctx.lineWidth = 2.2;
      const r = 30;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(pt.x + sx * r, pt.y + sy * r - sy * 11);
        ctx.lineTo(pt.x + sx * r, pt.y + sy * r);
        ctx.lineTo(pt.x + sx * r - sx * 11, pt.y + sy * r);
        ctx.stroke();
      }
      ctx.fillStyle = INK.sodium;
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${dist.toFixed(1)} nm`, pt.x, pt.y + r + 18);
    } else {
      // off-screen arrow: point at the course, always
      const rel = angleDiff(headingTo(s.plane.x, s.plane.y, target.x, target.y), s.plane.heading);
      const ax = W / 2 + Math.max(-520, Math.min(520, rel * 9));
      ctx.fillStyle = INK.sodium;
      ctx.beginPath();
      ctx.moveTo(ax, 118); ctx.lineTo(ax - 11, 140); ctx.lineTo(ax + 11, 140);
      ctx.closePath(); ctx.fill();
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${dist.toFixed(0)} nm`, ax, 160);
    }
  }
}

function drawPlane(ctx, s, t) {
  const p = s.plane;
  const cx = W / 2;
  const cy = H * 0.68 + Math.sin(t * 2.1) * p.turbulence * 7;
  // shadow on the water when low
  if (p.altFt < 900 && p.mode === 'air') {
    ctx.fillStyle = `rgba(0,0,0,${0.34 * (1 - p.altFt / 900)})`;
    ctx.beginPath();
    ctx.ellipse(cx + 26, cy + 118 - p.altFt * 0.05, 150, 17, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.bank * 0.55);
  const pitch = Math.max(-0.1, Math.min(0.12, -p.vsFpm * 0.00007));
  ctx.rotate(pitch);
  // high wing, the ambulance's broad shoulder
  const wing = ctx.createLinearGradient(-260, 0, 260, 0);
  wing.addColorStop(0, '#cfd8dc'); wing.addColorStop(0.5, '#f4f7f5'); wing.addColorStop(1, '#b9c6cb');
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-262, 16); ctx.lineTo(-58, -16); ctx.lineTo(58, -16); ctx.lineTo(262, 16);
  ctx.lineTo(246, 34); ctx.lineTo(-246, 34);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = INK.stretcher;
  ctx.fillRect(-262, 22, 52, 9);
  ctx.fillRect(210, 22, 52, 9);
  // fuselage
  const body = ctx.createLinearGradient(0, -64, 0, 74);
  body.addColorStop(0, '#ffffff'); body.addColorStop(0.55, '#e3eae8'); body.addColorStop(1, '#9fb2b5');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 8, 47, 76, 0, 0, Math.PI * 2);
  ctx.fill();
  // cheatline + twin stretcher crosses: the v5 promise, painted on
  ctx.fillStyle = INK.stretcher;
  ctx.fillRect(-47, 26, 94, 10);
  for (const sx of [-24, 24]) {
    ctx.fillRect(sx - 4, 44, 8, 24);
    ctx.fillRect(sx - 12, 52, 24, 8);
  }
  // cockpit glass, instruments lit behind it
  ctx.fillStyle = '#10222f';
  ctx.beginPath(); ctx.ellipse(0, -34, 34, 27, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(127,227,192,0.85)';
  for (let i = 0; i < 5; i++) ctx.fillRect(-22 + i * 10, -28 + (i % 2) * 7, 5, 3.4);
  ctx.fillStyle = 'rgba(255,180,84,0.9)';
  ctx.fillRect(-4, -42, 8, 4);
  // tail fin + stabilisers
  ctx.fillStyle = '#e8efec';
  ctx.beginPath();
  ctx.moveTo(-7, 62); ctx.lineTo(0, 18); ctx.lineTo(9, 62); ctx.closePath(); ctx.fill();
  ctx.fillStyle = INK.stretcher;
  ctx.fillRect(-3.4, 34, 7, 17);
  ctx.fillRect(-8.5, 39, 17, 6.4);
  ctx.fillStyle = '#d5dedb';
  ctx.beginPath();
  ctx.moveTo(-92, 70); ctx.lineTo(-16, 56); ctx.lineTo(16, 56); ctx.lineTo(92, 70);
  ctx.lineTo(84, 80); ctx.lineTo(-84, 80); ctx.closePath(); ctx.fill();
  // prop blur disc at the nose
  if (p.mode !== 'parked') {
    ctx.strokeStyle = `rgba(220,235,240,${0.16 + p.throttle * 0.3})`;
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.ellipse(0, -66, 56, 13, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,50,56,0.55)';
    ctx.lineWidth = 4;
    const ang = t * (14 + p.throttle * 40);
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * 52, -66 + Math.sin(ang) * 11);
    ctx.lineTo(-Math.cos(ang) * 52, -66 - Math.sin(ang) * 11);
    ctx.stroke();
  }
  // nav lights: port red, starboard green, strobe white
  const blink = Math.sin(t * 6) > 0.72;
  ctx.fillStyle = '#ff4038';
  ctx.beginPath(); ctx.arc(-258, 24, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#37e08b';
  ctx.beginPath(); ctx.arc(258, 24, 5, 0, Math.PI * 2); ctx.fill();
  if (blink) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(0, 74, 5.5, 0, Math.PI * 2); ctx.fill();
  }
  // gear when slow and low
  if (p.mode !== 'parked' && p.speedKt < 128) {
    ctx.strokeStyle = '#39434a';
    ctx.lineWidth = 5;
    for (const gx of [-30, 30]) {
      ctx.beginPath(); ctx.moveTo(gx, 66); ctx.lineTo(gx * 1.25, 96); ctx.stroke();
      ctx.fillStyle = '#14181c';
      ctx.beginPath(); ctx.ellipse(gx * 1.25, 101, 9, 13, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = INK.panel;
  ctx.strokeStyle = INK.panelEdge;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 9);
  ctx.fill(); ctx.stroke();
}

function drawHud(ctx, s, ui, t) {
  const p = s.plane;
  // top bar: clock, score, the night's ledger
  panel(ctx, 14, 12, 438, 46);
  ctx.textAlign = 'left';
  ctx.fillStyle = INK.paper;
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText(clockLabel(s), 28, 44);
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = INK.phosphor;
  ctx.fillText(`SAVED ${s.saved}/14`, 118, 43);
  ctx.fillStyle = s.lost ? INK.stretcher : INK.dim;
  ctx.fillText(`LOST ${s.lost}`, 232, 43);
  ctx.fillStyle = INK.sodium;
  ctx.fillText(`DROPS ${s.dropsDone}/3`, 300, 43);
  ctx.fillStyle = INK.paper;
  ctx.fillText(`${Math.round(s.score).toLocaleString('en-US')}`, 386, 43);
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillStyle = INK.dim;
  ctx.fillText('SCORE', 386, 24);
  // night progress
  ctx.fillStyle = 'rgba(127,227,192,0.25)';
  ctx.fillRect(28, 51, 410, 3);
  ctx.fillStyle = INK.phosphor;
  ctx.fillRect(28, 51, 410 * Math.min(1, s.minute / NIGHT_MINUTES), 3);

  // compass strip
  panel(ctx, W / 2 - 168, 12, 336, 40);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 30) {
    const hdg = ((Math.round(p.heading / 30) * 30 + d) % 360 + 360) % 360;
    const x = W / 2 + (angleDiff(hdg, p.heading)) * 2.9;
    if (x < W / 2 - 160 || x > W / 2 + 160) continue;
    const label = hdg === 0 ? 'N' : hdg === 90 ? 'E' : hdg === 180 ? 'S' : hdg === 270 ? 'W' : String(hdg / 10).padStart(2, '0');
    ctx.fillStyle = hdg % 90 === 0 ? INK.sodium : INK.dim;
    ctx.fillText(label, x, 38);
    ctx.fillRect(x - 0.7, 42, 1.4, 6);
  }
  ctx.fillStyle = INK.stretcher;
  ctx.beginPath();
  ctx.moveTo(W / 2, 14); ctx.lineTo(W / 2 - 7, 26); ctx.lineTo(W / 2 + 7, 26);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = INK.paper;
  ctx.font = '800 14px system-ui, sans-serif';
  ctx.fillText(`${String(Math.round(p.heading)).padStart(3, '0')}°`, W / 2, 66 - 14);

  // left instruments: speed and altitude tapes with target bugs
  drawTape(ctx, 16, 150, 'KT', p.speedKt, ui.speedTarget, 60, 210, 20);
  drawTape(ctx, 104, 150, 'FT', p.altFt, ui.altTarget, 0, 3600, 500);
  // vertical speed + turbulence
  panel(ctx, 16, 452, 168, 74);
  ctx.textAlign = 'left';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillStyle = INK.dim;
  ctx.fillText('VERTICAL', 28, 470);
  ctx.fillText('TURBULENCE', 28, 502);
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillStyle = INK.paper;
  ctx.fillText(`${p.vsFpm >= 0 ? '+' : ''}${Math.round(p.vsFpm)} fpm`, 28, 490);
  const bars = Math.round(p.turbulence * 10);
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i < bars
      ? (p.turbulence > 0.58 ? INK.stretcher : p.turbulence > 0.3 ? INK.sodium : INK.phosphor)
      : 'rgba(143,180,166,0.25)';
    ctx.fillRect(28 + i * 15, 508, 11, 12);
  }

  // fuel + mixture + damage
  panel(ctx, 16, 536, 252, 96);
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillStyle = INK.dim;
  ctx.fillText('FUEL GAL', 28, 556);
  ctx.fillText(p.lean ? 'MIXTURE LEAN (R)' : 'MIXTURE RICH (R)', 150, 556);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(28, 564, 228, 13);
  ctx.fillStyle = p.fuel < 22 ? INK.stretcher : p.fuel < 38 ? INK.sodium : INK.phosphor;
  ctx.fillRect(28, 564, 228 * Math.max(0, p.fuel / PLANE.fuelCapGal), 13);
  ctx.fillStyle = INK.paper;
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText(p.fuel.toFixed(0), 28, 600);
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillStyle = INK.dim;
  ctx.fillText(`airframe damage ${p.damage.toFixed(1)}`, 92, 600);
  if (p.mode === 'parked') {
    ctx.fillStyle = INK.sodium;
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(p.ready ? 'READY — T takeoff · F bowser' : 'ground crew working…', 28, 620);
  }

  drawStretchers(ctx, s);
  drawGate(ctx, s);
  drawChart(ctx, s, ui, t);
  drawLog(ctx, s);
  drawWarnings(ctx, s, t);
}

function drawTape(ctx, x, y, label, value, target, lo, hi, step) {
  const w = 76; const h = 288;
  panel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.clip();
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const pxPerUnit = h / ((hi - lo) * 0.42);
  for (let v = Math.floor(lo / step) * step; v <= hi; v += step) {
    const yy = y + h / 2 - (v - value) * pxPerUnit;
    if (yy < y + 8 || yy > y + h - 8) continue;
    ctx.fillStyle = INK.dim;
    ctx.fillRect(x + w - 16, yy, 10, 1.4);
    ctx.fillText(String(v), x + 7, yy + 4);
  }
  if (target !== undefined && target !== null) {
    const ty = y + h / 2 - (target - value) * pxPerUnit;
    if (ty > y + 4 && ty < y + h - 4) {
      ctx.fillStyle = INK.sodium;
      ctx.beginPath();
      ctx.moveTo(x + w - 2, ty); ctx.lineTo(x + w - 14, ty - 7); ctx.lineTo(x + w - 14, ty + 7);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,90,78,0.9)';
  ctx.fillRect(x + 3, y + h / 2 - 13, w - 6, 26);
  ctx.fillStyle = '#fff';
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(value)), x + w / 2, y + h / 2 + 6);
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillStyle = INK.dim;
  ctx.fillText(label, x + w / 2, y + h - 8);
}

function drawStretchers(ctx, s) {
  const x = W - 300; const y = 12;
  panel(ctx, x, y, 286, 96);
  ctx.textAlign = 'left';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillStyle = INK.dim;
  ctx.fillText('STRETCHERS — TWIN RIG', x + 14, y + 20);
  for (let i = 0; i < 2; i++) {
    const yy = y + 32 + i * 32;
    const id = s.aboard[i];
    ctx.strokeStyle = id !== undefined ? INK.stretcher : 'rgba(143,180,166,0.4)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.roundRect(x + 14, yy, 258, 26, 6); ctx.stroke();
    ctx.font = '800 13px system-ui, sans-serif';
    if (id !== undefined) {
      const c = s.calls[id];
      ctx.fillStyle = INK.paper;
      ctx.fillText(`${i === 0 ? 'A' : 'B'}  ${c.name} → hospital`, x + 24, yy + 18);
      ctx.fillStyle = c.left < 32 ? INK.stretcher : INK.sodium;
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.ceil(c.left)}m`, x + 262, yy + 18);
      ctx.textAlign = 'left';
    } else {
      ctx.fillStyle = INK.dim;
      ctx.fillText(`${i === 0 ? 'A' : 'B'}  empty — pair a second pickup`, x + 24, yy + 18);
    }
  }
}

function drawGate(ctx, s) {
  if (s.course < 0 || s.plane.mode === 'parked') return;
  const gate = gateFor(s, s.course);
  if (gate.dist > 7) return;
  const x = W / 2 - 150; const y = H - 118;
  panel(ctx, x, y, 300, 62);
  ctx.textAlign = 'center';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillStyle = INK.dim;
  ctx.fillText(`LANDING GATE — ${ATOLLS[s.course].name.toUpperCase()} · L TO LAND`, W / 2, y + 17);
  const lamps = [['DIST', gate.lamps.dist], ['ALT', gate.lamps.alt], ['SPEED', gate.lamps.speed], ['HDG', gate.lamps.heading]];
  lamps.forEach(([label, on], i) => {
    const lx = x + 48 + i * 68;
    ctx.fillStyle = on ? '#37e08b' : 'rgba(255,90,78,0.75)';
    ctx.beginPath(); ctx.arc(lx, y + 36, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = INK.paper;
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.fillText(label, lx, y + 57);
  });
  if (gate.green) {
    ctx.fillStyle = '#37e08b';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText('GATE GREEN', W / 2, y - 8);
  }
}

export const CHART = { x: W - 316, y: H - 302, w: 302, h: 288 };

function chartPoint(x, y) {
  // world nm -> chart px; chart spans x -47..43, y -43..41
  return {
    x: CHART.x + 16 + ((x + 47) / 90) * (CHART.w - 32),
    y: CHART.y + CHART.h - 30 - ((y + 43) / 84) * (CHART.h - 62),
  };
}

function drawChart(ctx, s, ui, t) {
  panel(ctx, CHART.x, CHART.y, CHART.w, CHART.h);
  ctx.textAlign = 'left';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillStyle = INK.dim;
  ctx.fillText('DISPATCH CHART — CLICK AN ATOLL · 1–9 COURSE', CHART.x + 12, CHART.y + 18);
  // front band
  ctx.save();
  ctx.beginPath(); ctx.roundRect(CHART.x, CHART.y, CHART.w, CHART.h, 9); ctx.clip();
  ctx.strokeStyle = 'rgba(120,170,230,0.30)';
  ctx.lineWidth = 34;
  ctx.beginPath();
  for (let y = -46; y <= 46; y += 6) {
    const x = -78 + s.minute * s.frontSpeed + y * 0.32;
    const pt = chartPoint(x, y);
    if (y === -46) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(170,205,245,0.8)';
  ctx.font = '700 9px system-ui, sans-serif';
  const frontLabel = chartPoint(-78 + s.minute * s.frontSpeed + 34 * 0.32, 34);
  if (frontLabel.x > CHART.x && frontLabel.x < CHART.x + CHART.w) {
    ctx.fillText('SQUALL FRONT', frontLabel.x - 34, frontLabel.y);
  }
  // course line
  const planePt = chartPoint(s.plane.x, s.plane.y);
  let targetPt = null;
  if (s.course >= 0) targetPt = chartPoint(ATOLLS[s.course].x, ATOLLS[s.course].y);
  else if (s.courseDrop >= 0 && s.drops[s.courseDrop]) targetPt = chartPoint(s.drops[s.courseDrop].x, s.drops[s.courseDrop].y);
  if (targetPt) {
    ctx.strokeStyle = INK.sodium;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(planePt.x, planePt.y); ctx.lineTo(targetPt.x, targetPt.y); ctx.stroke();
    ctx.setLineDash([]);
  }
  // drops
  for (const d of s.drops) {
    if (d.state !== 'open') continue;
    const pt = chartPoint(d.x, d.y);
    ctx.strokeStyle = INK.phosphor;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, 7 + Math.sin(t * 4) * 1.6, 0, Math.PI * 2); ctx.stroke();
  }
  // atolls with call clocks
  ATOLLS.forEach((a, i) => {
    const pt = chartPoint(a.x, a.y);
    const openHere = s.calls.filter((c) => c.state === 'open' && c.atoll === i);
    ctx.fillStyle = i === s.course ? INK.sodium : '#9fd8c4';
    ctx.beginPath(); ctx.arc(pt.x, pt.y, i === s.course ? 5.4 : 4, 0, Math.PI * 2); ctx.fill();
    if (a.hospital) {
      ctx.fillStyle = INK.stretcher;
      ctx.fillRect(pt.x - 1.6, pt.y - 11, 3.2, 7);
      ctx.fillRect(pt.x - 3.6, pt.y - 9, 7.2, 3);
    }
    const flip = pt.x > CHART.x + CHART.w - 78;
    ctx.textAlign = flip ? 'right' : 'left';
    const labelX = flip ? pt.x - 7 : pt.x + 7;
    ctx.font = '600 9.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(232,242,236,0.92)';
    ctx.fillText(`${i + 1} ${a.name}`, labelX, pt.y + 3);
    openHere.forEach((c, k) => {
      ctx.fillStyle = c.left < 32 ? INK.stretcher : INK.sodium;
      ctx.font = '700 9.5px system-ui, sans-serif';
      ctx.fillText(`${c.name} ${Math.ceil(c.left)}m`, labelX, pt.y + 14 + k * 11);
    });
    ctx.textAlign = 'left';
  });
  // plane wedge
  ctx.save();
  ctx.translate(planePt.x, planePt.y);
  ctx.rotate(s.plane.heading * DEG);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.6); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  // dispatcher plan line under the chart title area
  ctx.font = '600 10.5px system-ui, sans-serif';
  ctx.fillStyle = INK.phosphor;
  const plan = (ui.autopilot ? 'AUTOPILOT: ' : 'DISPATCH: ') + s.planReason;
  ctx.fillText(plan.slice(0, 52), CHART.x + 12, CHART.y + CHART.h - 10);
}

function drawLog(ctx, s) {
  const lines = s.log.slice(-4);
  ctx.textAlign = 'left';
  ctx.font = '600 12.5px system-ui, sans-serif';
  lines.forEach((line, i) => {
    const y = H - 72 + i * 18;
    ctx.fillStyle = 'rgba(4,12,18,0.55)';
    const text = `${line.clock}  ${line.text}`;
    ctx.fillRect(14, y - 13, Math.min(462, ctx.measureText(text).width + 16), 17);
    ctx.fillStyle = i === lines.length - 1 ? INK.paper : INK.dim;
    ctx.fillText(text.slice(0, 64), 22, y);
  });
}

function drawWarnings(ctx, s, t) {
  const p = s.plane;
  const warnings = [];
  if (p.mode === 'air' && p.fuel < 22) warnings.push('FUEL LOW');
  if (p.mode === 'air' && p.speedKt > PLANE.stressKt && p.turbulence > PLANE.stressTurb) warnings.push('SLOW DOWN — AIRFRAME STRESS');
  if (p.mode === 'air' && p.speedKt < PLANE.stallKt + 8 && p.altFt > 60) warnings.push('STALL WARNING');
  const critical = s.calls.find((c) => (c.state === 'open' || c.state === 'aboard') && c.left < 18);
  if (critical) warnings.push(`${critical.name.toUpperCase()} ${Math.ceil(critical.left)} MIN`);
  warnings.slice(0, 2).forEach((text, i) => {
    if (Math.sin(t * 7) < -0.25) return;
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(text).width + 30;
    ctx.fillStyle = 'rgba(120,18,12,0.88)';
    ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, 86 + i * 34, w, 27, 6); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(text, W / 2, 105 + i * 34);
  });
}

export function drawScene(ctx, s, ui, t) {
  ctx.clearRect(0, 0, W, H);
  drawSky(ctx, s, t);
  drawSea(ctx, s, t);
  drawFront(ctx, s, t);
  // far islands first so near ones overlap honestly
  const order = ATOLLS.map((a, i) => [distNm(s.plane.x, s.plane.y, a.x, a.y), i])
    .sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) drawAtoll(ctx, s, i, t);
  drawCallsAndDrops(ctx, s, t);
  drawPlane(ctx, s, t);
  drawHud(ctx, s, ui, t);
}

export function drawBrief(ctx, s, t) {
  drawScene(ctx, s, { speedTarget: 0, altTarget: 0, autopilot: false }, t);
  ctx.fillStyle = 'rgba(3,9,15,0.62)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK.sodium;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('MAKE.FUN FLIGHT GAME · AIR AMBULANCE · ONE NIGHT', W / 2, 118);
  ctx.fillStyle = INK.paper;
  ctx.font = '900 84px system-ui, sans-serif';
  ctx.fillText('SECOND WATCH', W / 2, 196);
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillStyle = INK.phosphor;
  ctx.fillText('9 atolls · 2 hospitals · 14 patients · 3 supply drops · 2 stretchers · 1 squall front', W / 2, 234);
  ctx.fillStyle = INK.paper;
  ctx.font = '500 17px system-ui, sans-serif';
  const lines = [
    'Pair pickups on one sortie — the second stretcher is the whole trick.',
    'Land with the gate green: distance, altitude, speed, heading.',
    'Lean the mixture to stretch fuel; slow below 148 kt inside the front.',
    '',
    '← → bank · ↑ ↓ speed · W/S climb & sink · 1–9 course · T takeoff · L land',
    'B drop crate · F bowser · R mixture · P autopilot · M sound · Space pause',
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, 292 + i * 30));
  if (Math.sin(t * 3.4) > -0.35) {
    ctx.fillStyle = INK.sodium;
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillText('PRESS ENTER — WHEELS UP AT MIDNIGHT', W / 2, 520);
  }
}

export function drawDawnReport(ctx, s, t) {
  drawScene(ctx, s, { speedTarget: 0, altTarget: 0, autopilot: false }, t);
  ctx.fillStyle = 'rgba(10,16,26,0.58)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 330, 120, 660, 430);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK.sodium;
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('DAWN STAND-DOWN · SECOND WATCH REPORT', W / 2, 168);
  ctx.fillStyle = INK.paper;
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText(`${s.saved} SAVED`, W / 2, 240);
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillStyle = INK.phosphor;
  ctx.fillText(`${s.lost} lost · ${s.dropsDone}/3 supply drops · ${s.landings} landings · ${s.goArounds} go-arounds`, W / 2, 284);
  ctx.fillText(`airframe damage ${s.plane.damage.toFixed(1)} · fuel remaining ${s.plane.fuel.toFixed(0)} gal`, W / 2, 316);
  ctx.fillStyle = INK.paper;
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText(Math.round(s.score).toLocaleString('en-US'), W / 2, 386);
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillStyle = INK.dim;
  ctx.fillText('FINAL SCORE', W / 2, 410);
  const grade = s.saved >= 13 ? 'The archipelago sleeps because you did not.'
    : s.saved >= 10 ? 'A hard night, honestly flown.'
      : s.saved >= 7 ? 'The chart remembers the ones who waited.'
        : 'Dawn is not a verdict. Fly it again.';
  ctx.fillStyle = INK.paper;
  ctx.font = 'italic 600 18px system-ui, sans-serif';
  ctx.fillText(grade, W / 2, 462);
  if (Math.sin(t * 3.4) > -0.35) {
    ctx.fillStyle = INK.sodium;
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillText('ENTER — FLY THE NEXT NIGHT', W / 2, 512);
  }
}
