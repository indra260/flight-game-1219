// Second Watch browser shell: keyboard and chart input, the frame
// loop, and the brief/flying/dawn state machine. All rules live in
// sim.js; this file only translates hands into inputs.

import { ATOLLS, PLANE } from './data.js';
import { createNight, step, autopilotInput, planSortie } from './sim.js';
import { drawScene, drawBrief, drawDawnReport, CHART } from './render.js';
import { NightAudio } from './audio.js';
import { shotFromUrl, stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = new NightAudio();

const shot = shotFromUrl(window.location.search);
let night = shot ? stageShot(shot) : createNight(1219);
let ui = {
  speedTarget: PLANE.cruiseKt,
  altTarget: 1900,
  autopilot: !!shot,
  paused: false,
  timeScale: 30, // sim-seconds per real second: a night in about twelve minutes
  refuelArmed: false,
};
const keys = new Set();
let pendingAction = null;
let startTime = performance.now();

function resetNight(seed) {
  night = createNight(seed);
  ui.speedTarget = PLANE.cruiseKt;
  ui.altTarget = 1900;
  ui.autopilot = false;
  ui.paused = false;
  ui.refuelArmed = false;
}

function playerInput() {
  const p = night.plane;
  let turn = 0;
  if (keys.has('ArrowLeft') || keys.has('a')) turn -= 1;
  if (keys.has('ArrowRight') || keys.has('d')) turn += 1;
  if (keys.has('ArrowUp')) ui.speedTarget = Math.min(PLANE.maxKt, ui.speedTarget + 1.6);
  if (keys.has('ArrowDown')) ui.speedTarget = Math.max(PLANE.stallKt + 6, ui.speedTarget - 1.6);
  if (keys.has('w')) ui.altTarget = Math.min(PLANE.ceilingFt, ui.altTarget + 26);
  if (keys.has('s')) ui.altTarget = Math.max(0, ui.altTarget - 26);
  const input = {
    turn,
    speedTarget: ui.speedTarget,
    altTarget: ui.altTarget,
    lean: p.lean,
    refuelTo: ui.refuelArmed ? PLANE.fuelCapGal : 0,
  };
  if (pendingAction) {
    input.action = pendingAction;
    pendingAction = null;
  }
  return input;
}

function frame(now) {
  const t = (now - startTime) / 1000;
  if (shot) {
    if (shot.name === 'brief') drawBrief(ctx, night, 1.2);
    else drawScene(ctx, night, { ...ui, speedTarget: night.plane.speedKt, altTarget: night.plane.altFt }, 1.2);
    return; // hold the staged frame for the camera
  }
  if (night.phase === 'brief') {
    drawBrief(ctx, night, t);
  } else if (night.phase === 'done' || night.over) {
    drawDawnReport(ctx, night, t);
  } else {
    if (!ui.paused) {
      const steps = Math.round(ui.timeScale / 6); // six sim batches per frame at 60fps
      for (let i = 0; i < steps && !night.over; i++) {
        const input = ui.autopilot ? autopilotInput(night) : playerInput();
        if (ui.autopilot) {
          ui.speedTarget = input.speedTarget ?? ui.speedTarget;
          ui.altTarget = input.altTarget ?? ui.altTarget;
        } else {
          night.planReason = planSortie(night).reason;
        }
        step(night, input);
        for (const ev of night.events.splice(0)) audio.event(ev.kind);
      }
      audio.update(night.plane);
    }
    drawScene(ctx, night, ui, t);
    if (ui.paused) {
      ctx.fillStyle = 'rgba(3,9,15,0.45)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#e8f2ec';
      ctx.font = '800 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED — SPACE TO RESUME', canvas.width / 2, canvas.height / 2);
    }
  }
  requestAnimationFrame(frame);
}

window.addEventListener('keydown', (e) => {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
  audio.ensure();
  if (key === 'Enter') {
    if (night.phase === 'brief') night.phase = 'flying';
    else if (night.over) { resetNight(1219 + Math.floor(Math.random() * 9000)); night.phase = 'flying'; }
    return;
  }
  if (night.phase !== 'flying' || night.over) return;
  keys.add(key);
  if (key >= '1' && key <= '9') {
    night.course = Number(key) - 1;
    night.courseDrop = -1;
    ui.autopilot = false;
  } else if (key === '0') {
    const open = night.drops.find((d) => d.state === 'open');
    if (open) { night.courseDrop = open.id; night.course = -1; ui.autopilot = false; }
  } else if (key === 't') pendingAction = 'takeoff';
  else if (key === 'l') pendingAction = 'land';
  else if (key === 'b') pendingAction = 'drop';
  else if (key === 'f') ui.refuelArmed = !ui.refuelArmed;
  else if (key === 'r') night.plane.lean = !night.plane.lean;
  else if (key === 'p') ui.autopilot = !ui.autopilot;
  else if (key === 'm') audio.toggleMute();
  else if (key === ' ') ui.paused = !ui.paused;
  else if (key === 'x') ui.timeScale = ui.timeScale >= 60 ? 15 : ui.timeScale * 2;
});

window.addEventListener('keyup', (e) => {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys.delete(key);
});

canvas.addEventListener('click', (e) => {
  audio.ensure();
  if (night.phase === 'brief') { night.phase = 'flying'; return; }
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (canvas.width / rect.width);
  const y = (e.clientY - rect.top) * (canvas.height / rect.height);
  if (x < CHART.x || x > CHART.x + CHART.w || y < CHART.y || y > CHART.y + CHART.h) return;
  // nearest atoll on the chart wins the course
  let best = -1;
  let bestD = Infinity;
  ATOLLS.forEach((a, i) => {
    const px = CHART.x + 16 + ((a.x + 47) / 90) * (CHART.w - 32);
    const py = CHART.y + CHART.h - 30 - ((a.y + 43) / 84) * (CHART.h - 62);
    const d = Math.hypot(px - x, py - y);
    if (d < bestD) { bestD = d; best = i; }
  });
  if (best >= 0 && bestD < 46) {
    night.course = best;
    night.courseDrop = -1;
    ui.autopilot = false;
  }
});

requestAnimationFrame(frame);
