// Second Watch simulation: deterministic, headless, no DOM. The same
// step() drives the browser game, the autopilot QA harness, and the
// screenshot fast-forward, so what the judge sees is what was tested.
//
// The v5 idea in one line: two stretchers and a dispatcher that plans
// pairs. A pickup that lies along the road to hospital is not a detour,
// it is the second half of the same sortie.

import {
  ATOLLS, PATIENTS, DROPS, PLANE, SCORE, NIGHT_MINUTES, START_CLOCK,
  atollIndex, distNm, nearestHospital, nearestFuel, legMinutes, legFuelGal,
} from './data.js';

const DT = 1 / 60; // one simulated second, in minutes
const DEG = Math.PI / 180;

export function headingTo(x, y, tx, ty) {
  const h = Math.atan2(tx - x, ty - y) / DEG;
  return (h + 360) % 360;
}

export function angleDiff(a, b) {
  let d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

export function clockLabel(s) {
  const t = (START_CLOCK + Math.floor(s.minute)) % (24 * 60);
  const hh = String(Math.floor(t / 60)).padStart(2, '0');
  const mm = String(t % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function nextRandom(s) {
  // mulberry32, state carried in the night so replays are exact
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createNight(seed = 1219) {
  const s = {
    seed,
    rng: (seed * 2654435761) >>> 0,
    minute: 0,
    phase: 'brief',
    over: false,
    score: 0,
    saved: 0,
    lost: 0,
    landings: 0,
    goArounds: 0,
    dropsDone: 0,
    course: -1,
    courseDrop: -1,
    events: [],
    log: [],
    planReason: 'awaiting first call',
    frontSpeed: 0.36 + nextRandom({ rng: (seed * 97 + 13) >>> 0 }) * 0.1,
    plane: {
      x: ATOLLS[0].x, y: ATOLLS[0].y,
      heading: ATOLLS[0].runway, altFt: 0, speedKt: 0, throttle: 0,
      bank: 0, vsFpm: 0, fuel: 84, damage: 0, turbulence: 0,
      atoll: 0, mode: 'parked', workT: 0, ready: true, lean: true,
      refuelTo: 0, fuelWarned: false, rollT: 0,
    },
    calls: [],
    drops: [],
    aboard: [],
  };
  s.calls = PATIENTS.map((p, i) => {
    const jitter = (nextRandom(s) - 0.5) * 12;
    const windowScale = 0.93 + nextRandom(s) * 0.15;
    return {
      id: i, name: p.name, note: p.note, acuity: p.acuity,
      atoll: atollIndex(p.atoll),
      callAt: Math.max(0, p.call + jitter),
      left: Math.round(p.window * windowScale),
      state: 'waiting',
    };
  });
  s.drops = DROPS.map((d, i) => ({
    id: i, name: d.name, x: d.x, y: d.y, altLo: d.altLo, altHi: d.altHi,
    callAt: d.call + (nextRandom(s) - 0.5) * 10,
    left: Math.round(d.window * (0.94 + nextRandom(s) * 0.12)),
    state: 'waiting',
  }));
  pushLog(s, 'Second Watch on the ramp at Kestrel. Two stretchers, full chart.');
  return s;
}

function pushLog(s, text) {
  s.log.push({ clock: clockLabel(s), text });
  if (s.log.length > 40) s.log.shift();
}

function emit(s, kind, text) {
  s.events.push({ kind, text });
  if (text) pushLog(s, text);
}

// The squall front: a diagonal band walking west to east all night.
// Inside it the airframe complains above 148 kt — slow down or pay.
export function turbulenceAt(s, x, y) {
  const frontX = -78 + s.minute * s.frontSpeed + y * 0.32;
  const d = Math.abs(x - frontX);
  const band = Math.exp(-(d * d) / (2 * 13 * 13));
  const cells = 0.16 * Math.sin(x * 0.21 + s.minute * 0.05) * Math.cos(y * 0.17 - s.minute * 0.03);
  return Math.max(0, Math.min(1, band * 0.92 + cells));
}

export function gateFor(s, atollIdx) {
  const p = s.plane;
  const a = ATOLLS[atollIdx];
  const dist = distNm(p.x, p.y, a.x, a.y);
  const align = Math.min(
    Math.abs(angleDiff(p.heading, a.runway)),
    Math.abs(angleDiff(p.heading, a.runway + 180)),
  );
  const lamps = {
    dist: dist < 2.7,
    alt: p.altFt < 860,
    speed: p.speedKt < 116,
    heading: align < 36,
  };
  return { dist, align, lamps, green: lamps.dist && lamps.alt && lamps.speed && lamps.heading };
}

function expireCalls(s) {
  for (const c of s.calls) {
    if (c.state !== 'open' && c.state !== 'aboard') continue;
    c.left -= DT;
    if (c.left <= 0) {
      const wasAboard = c.state === 'aboard';
      c.state = 'lost';
      s.aboard = s.aboard.filter((id) => id !== c.id);
      s.lost += 1;
      s.score += SCORE.lost;
      emit(s, 'lost', `${c.name} at ${ATOLLS[c.atoll].name} is lost${wasAboard ? ' aboard' : ''}. The chart goes quiet.`);
    }
  }
  for (const d of s.drops) {
    if (d.state !== 'open') continue;
    d.left -= DT;
    if (d.left <= 0) {
      d.state = 'missed';
      emit(s, 'dropMissed', `${d.name} window closed. The village waits for daylight.`);
    }
  }
}

function spawnCalls(s) {
  for (const c of s.calls) {
    if (c.state === 'waiting' && s.minute >= c.callAt) {
      c.state = 'open';
      emit(s, 'call', `MAYDAY relay: ${c.name}, ${ATOLLS[c.atoll].name} — ${c.note}. ${Math.round(c.left)} min on the clock.`);
    }
  }
  for (const d of s.drops) {
    if (d.state === 'waiting' && s.minute >= d.callAt) {
      d.state = 'open';
      emit(s, 'dropCall', `Supply drop lit: ${d.name}, ring ${d.altLo}–${d.altHi} ft.`);
    }
  }
}

function groundWork(s) {
  // Runs once, on touchdown: unload, load, and set the bowser clock.
  const p = s.plane;
  const a = ATOLLS[p.atoll];
  let work = PLANE.turnMinutes;
  if (a.hospital && s.aboard.length > 0) {
    for (const id of [...s.aboard]) {
      const c = s.calls[id];
      c.state = 'saved';
      s.saved += 1;
      const gain = Math.round(SCORE.savedBase + c.acuity * SCORE.savedAcuity + Math.max(0, c.left) * SCORE.savedMinuteLeft);
      s.score += gain;
      emit(s, 'saved', `${c.name} handed over at ${a.name} with ${Math.max(0, Math.round(c.left))} min to spare. +${gain}`);
    }
    s.aboard = [];
    work += PLANE.unloadMinutes;
  }
  const waiting = s.calls
    .filter((c) => c.state === 'open' && c.atoll === p.atoll)
    .sort((u, v) => (v.acuity - u.acuity) || (u.left - v.left));
  for (const c of waiting) {
    if (s.aboard.length >= PLANE.stretchers) break;
    c.state = 'aboard';
    s.aboard.push(c.id);
    work += PLANE.loadMinutes;
    emit(s, 'loaded', `${c.name} on stretcher ${s.aboard.length === 1 ? 'A' : 'B'} at ${a.name}. ${Math.round(c.left)} min left.`);
  }
  p.workT = work;
  p.ready = false;
}

function touchdown(s) {
  const p = s.plane;
  const gate = gateFor(s, s.course);
  const quality = (p.speedKt <= 112 && p.altFt <= 240 && gate.align <= 26) ? 'greased'
    : (p.speedKt <= 122 && gate.align <= 36) ? 'firm' : 'hard';
  p.atoll = s.course;
  p.x = ATOLLS[p.atoll].x;
  p.y = ATOLLS[p.atoll].y;
  p.altFt = 0;
  p.speedKt = 0;
  p.throttle = 0;
  p.mode = 'parked';
  s.landings += 1;
  if (quality === 'greased') { s.score += SCORE.greased; emit(s, 'greased', `Greased it at ${ATOLLS[p.atoll].name}. The nurse did not look up.`); }
  if (quality === 'firm') { s.score += SCORE.firm; emit(s, 'firmLanding', `Firm arrival at ${ATOLLS[p.atoll].name}.`); }
  if (quality === 'hard') {
    const dmg = 5 + Math.max(0, p.speedKt - 104) * 0.22;
    p.damage += dmg;
    s.score += SCORE.hard + Math.round(dmg * SCORE.damagePoint);
    emit(s, 'hardLanding', `Hard landing at ${ATOLLS[p.atoll].name}. Airframe +${dmg.toFixed(1)} damage.`);
  }
  groundWork(s);
}

export function step(s, input = {}) {
  if (s.over) return s;
  const p = s.plane;
  s.minute += DT;
  spawnCalls(s);
  expireCalls(s);

  if (input.course !== undefined && input.course !== null) { s.course = input.course; s.courseDrop = -1; }
  if (input.courseDrop !== undefined && input.courseDrop !== null) { s.courseDrop = input.courseDrop; s.course = -1; }
  if (input.lean !== undefined) p.lean = !!input.lean;
  if (input.refuelTo !== undefined) p.refuelTo = input.refuelTo;

  p.turbulence = turbulenceAt(s, p.x, p.y);

  if (p.mode === 'parked') {
    p.speedKt = 0;
    p.altFt = 0;
    if (p.workT > 0) p.workT -= DT;
    const wantsFuel = ATOLLS[p.atoll].fuel && p.refuelTo > p.fuel + 0.4;
    if (wantsFuel) { // bowser crew works while stretchers move
      p.fuel = Math.min(p.refuelTo, PLANE.fuelCapGal, p.fuel + PLANE.bowserGalMin * DT);
    }
    p.ready = p.workT <= 0 && !wantsFuel;
    if (input.action === 'takeoff' && p.ready) {
      p.mode = 'roll';
      p.rollT = 0.32;
      p.atoll = -1;
      emit(s, 'takeoff', 'Wheels up. Second Watch is airborne.');
    }
  } else if (p.mode === 'roll') {
    p.rollT -= DT;
    p.speedKt += (PLANE.slowKt - p.speedKt) * 0.09;
    p.throttle = 1;
    burnFuel(s);
    if (p.rollT <= 0) { p.mode = 'air'; p.altFt = 60; }
  } else {
    // airborne
    const turn = Math.max(-1, Math.min(1, input.turn || 0));
    p.bank += (turn * 0.62 - p.bank) * 0.08;
    p.heading = (p.heading + turn * PLANE.turnDegPerSec + (nextRandom(s) - 0.5) * p.turbulence * 1.1 + 360) % 360;
    const speedTarget = Math.max(PLANE.stallKt + 4, Math.min(PLANE.maxKt, input.speedTarget ?? PLANE.cruiseKt));
    const accel = speedTarget > p.speedKt ? 1.9 : 2.6;
    p.speedKt += Math.max(-accel, Math.min(accel, speedTarget - p.speedKt));
    p.throttle = Math.max(0, Math.min(1, (p.speedKt - 70) / 130));
    const altTarget = Math.max(0, Math.min(PLANE.ceilingFt, input.altTarget ?? 2400));
    const rate = altTarget > p.altFt ? PLANE.climbFpm : PLANE.sinkFpm;
    const prevAlt = p.altFt;
    p.altFt += Math.max(-rate / 60, Math.min(rate / 60, altTarget - p.altFt));
    p.altFt += (nextRandom(s) - 0.5) * p.turbulence * 7;
    if (p.speedKt < PLANE.stallKt + 6) p.altFt -= 26; // mushy wing, nose drops
    if (p.fuel <= 0) p.altFt -= 30; // engine out: glide, pray, pick a reef
    p.altFt = Math.max(0, p.altFt);
    p.vsFpm = (p.altFt - prevAlt) * 60;
    const nmPerSec = p.speedKt / 3600;
    p.x += Math.sin(p.heading * DEG) * nmPerSec;
    p.y += Math.cos(p.heading * DEG) * nmPerSec;
    burnFuel(s);
    if (p.speedKt > PLANE.stressKt && p.turbulence > PLANE.stressTurb) {
      const dmg = DT * 2.4;
      p.damage += dmg;
      s.score += dmg * SCORE.damagePoint;
      if (Math.floor(s.minute * 2) !== Math.floor((s.minute - DT) * 2)) {
        emit(s, 'stress', 'Airframe groaning in the front. Slow below 148 kt.');
      }
    }
    if (input.action === 'drop' && s.courseDrop >= 0) tryDrop(s);
    if (input.action === 'land' && s.course >= 0) {
      const gate = gateFor(s, s.course);
      if (gate.dist < 0.48 && p.altFt < 330 && p.speedKt < 128 && gate.align < 44) {
        touchdown(s);
      } else if (p.altFt < 420 && gate.dist < 1.4) {
        s.goArounds += 1;
        s.score += SCORE.goAround;
        emit(s, 'goAround', `Gate not green at ${ATOLLS[s.course].name} — going around.`);
      }
    }
    if (p.mode === 'air' && p.altFt <= 1 && p.speedKt < 130 && s.course >= 0 && gateFor(s, s.course).dist < 0.5) {
      touchdown(s);
    }
  }

  const allResolved = s.calls.every((c) => c.state === 'saved' || c.state === 'lost');
  if (s.minute >= NIGHT_MINUTES || (allResolved && p.mode === 'parked' && s.minute > 60)) {
    s.over = true;
    s.phase = 'done';
    emit(s, 'dawn', `Dawn stand-down. ${s.saved} saved, ${s.lost} lost, ${s.dropsDone} drops away.`);
  }
  return s;
}

function burnFuel(s) {
  const p = s.plane;
  const burn = p.lean ? PLANE.burnLeanGalMin : PLANE.burnRichGalMin;
  const load = 0.82 + p.throttle * 0.36;
  p.fuel = Math.max(0, p.fuel - burn * load * DT);
  if (p.fuel < 22 && !p.fuelWarned) {
    p.fuelWarned = true;
    emit(s, 'fuelLow', `Fuel low: ${p.fuel.toFixed(0)} gal. Plan a bowser.`);
  }
  if (p.fuel > 30) p.fuelWarned = false;
}

function tryDrop(s) {
  const p = s.plane;
  const d = s.drops[s.courseDrop];
  if (!d || d.state !== 'open') return;
  const dist = distNm(p.x, p.y, d.x, d.y);
  if (dist < 0.6 && p.altFt >= d.altLo - 60 && p.altFt <= d.altHi + 60) {
    d.state = 'done';
    s.dropsDone += 1;
    s.score += SCORE.drop;
    emit(s, 'dropDone', `${d.name} away clean through the ring. +${SCORE.drop}`);
  }
}

// ---------------------------------------------------------------------
// Dispatch: beam lookahead over sorties. A sortie is a sequence of
// pickups ending at a hospital; we score the best few complete
// sequences, not just the nearest flashing light on the chart.
// ---------------------------------------------------------------------

function routeMinutes(points) {
  let t = 0;
  for (let i = 1; i < points.length; i++) {
    t += legMinutes(distNm(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y));
    t += PLANE.loadMinutes + PLANE.turnMinutes;
  }
  return t;
}

export function planSortie(s) {
  const p = s.plane;
  const here = { x: p.x, y: p.y };
  const open = s.calls.filter((c) => c.state === 'open');
  const aboardCalls = s.aboard.map((id) => s.calls[id]);
  const freeStretchers = PLANE.stretchers - s.aboard.length;
  const minAboardLeft = aboardCalls.length ? Math.min(...aboardCalls.map((c) => c.left)) : Infinity;

  const candidates = [];
  // Opportunity cost: a sortie that strands another open call past
  // its window is charged for that life, however elegant the pairing.
  const stranded = (eta, servedIds) => open
    .filter((c) => !servedIds.includes(c.id) && c.left < eta + 26)
    .reduce((sum, c) => sum + 150 + c.acuity * 35, 0);
  const urgency = (left) => Math.max(0, 105 - left) * 2.1;
  // Option 1: straight to hospital (always on the table with patients aboard)
  if (aboardCalls.length > 0) {
    const h = nearestHospital(p.x, p.y);
    const eta = legMinutes(distNm(p.x, p.y, ATOLLS[h].x, ATOLLS[h].y));
    candidates.push({
      kind: 'hospital', atoll: h, eta, feasible: eta < minAboardLeft - 1,
      value: 235 + aboardCalls.reduce((a, c) => a + c.acuity * 22, 0) - eta * 0.4
        + Math.max(0, 48 - minAboardLeft) * 7,
      reason: `deliver ${aboardCalls.map((c) => c.name).join(' + ')} to ${ATOLLS[h].name}`,
      routeNm: distNm(p.x, p.y, ATOLLS[h].x, ATOLLS[h].y),
    });
  }
  // Option 2: one or two pickups, then hospital. Beam over pairs.
  if (freeStretchers > 0) {
    for (const c of open) {
      const pickup = ATOLLS[c.atoll];
      const h = nearestHospital(pickup.x, pickup.y);
      const solo = [here, pickup, ATOLLS[h]];
      const soloEta = routeMinutes(solo);
      const aboardOk = aboardCalls.every((a) => soloEta < a.left - 1);
      if (soloEta < c.left - 1 && aboardOk) {
        candidates.push({
          kind: 'pickup', atoll: c.atoll, patient: c.id, eta: soloEta, feasible: true,
          value: 315 + c.acuity * 46 + urgency(c.left) - soloEta * 0.55 - stranded(soloEta, [c.id]),
          reason: `pick up ${c.name} at ${pickup.name}, ${Math.round(c.left)} min left`,
          routeNm: distNm(p.x, p.y, pickup.x, pickup.y) + distNm(pickup.x, pickup.y, ATOLLS[h].x, ATOLLS[h].y),
        });
      }
      if (freeStretchers > 1) {
        for (const c2 of open) {
          if (c2.id === c.id || c2.atoll === c.atoll) continue;
          const second = ATOLLS[c2.atoll];
          const h2 = nearestHospital(second.x, second.y);
          const pair = [here, pickup, second, ATOLLS[h2]];
          const pairEta = routeMinutes(pair);
          const firstLeg = routeMinutes([here, pickup]);
          if (pairEta < c.left - 1 && pairEta < c2.left - 1 && firstLeg < c.left - 1) {
            const solo2 = routeMinutes([here, second, ATOLLS[nearestHospital(second.x, second.y)]]);
            const saved = soloEta + solo2 - pairEta;
            candidates.push({
              kind: 'pickup', atoll: c.atoll, patient: c.id, eta: pairEta, feasible: true,
              value: 520 + (c.acuity + c2.acuity) * 46 + saved * 1.6 - pairEta * 0.55
                + urgency(Math.min(c.left, c2.left)) - stranded(pairEta, [c.id, c2.id]),
              reason: `pair ${c.name} (${pickup.name}) with ${c2.name} (${second.name}), one sortie, two stretchers`,
              routeNm: distNm(p.x, p.y, pickup.x, pickup.y) + distNm(pickup.x, pickup.y, second.x, second.y)
                + distNm(second.x, second.y, ATOLLS[h2].x, ATOLLS[h2].y),
            });
          }
        }
      }
    }
  }
  candidates.sort((a, b) => b.value - a.value);
  const best = candidates.find((c) => c.feasible) || candidates[0] || null;

  // Supply drops ride along when the detour is cheap or the chart is quiet.
  const openDrops = s.drops.filter((d) => d.state === 'open');
  for (const d of openDrops) {
    const toRing = distNm(p.x, p.y, d.x, d.y);
    const ringEta = legMinutes(toRing);
    if (ringEta > d.left - 1) continue;
    if (!best) {
      return { kind: 'drop', drop: d.id, atoll: -1, eta: ringEta, feasible: true, routeNm: toRing + 30,
        reason: `quiet chart: run the ${d.name} ring` };
    }
    const target = ATOLLS[best.atoll];
    const direct = distNm(p.x, p.y, target.x, target.y);
    const via = toRing + distNm(d.x, d.y, target.x, target.y);
    const detourMin = legMinutes(via) - legMinutes(direct);
    const slack = best.kind === 'hospital' ? minAboardLeft - best.eta : 40;
    if (detourMin < 4 && slack > detourMin + 30 && d.left < 130) {
      return { kind: 'drop', drop: d.id, atoll: -1, eta: ringEta, feasible: true,
        routeNm: via, reason: `${d.name} ring is ${detourMin.toFixed(0)} min off the road — take it on the way` };
    }
  }
  if (best) return best;
  // Nothing feasible: if patients wait somewhere unreachable in time,
  // still fly at the least-hopeless one; otherwise park at a hospital.
  if (open.length && freeStretchers > 0) {
    const c = [...open].sort((a, b) => b.left - a.left)[0];
    return { kind: 'pickup', atoll: c.atoll, eta: 999, feasible: false, routeNm: 60,
      reason: `long shot: ${c.name} at ${ATOLLS[c.atoll].name}` };
  }
  if (aboardCalls.length) {
    const h = nearestHospital(p.x, p.y);
    return { kind: 'hospital', atoll: h, eta: 999, feasible: false, routeNm: 40, reason: 'get them home' };
  }
  const h = nearestHospital(p.x, p.y);
  return { kind: 'park', atoll: h, eta: 0, feasible: true, routeNm: 0, reason: 'chart quiet — hold at hospital' };
}

function navInput(s, tx, ty, altTarget, speedTarget) {
  const p = s.plane;
  const want = headingTo(p.x, p.y, tx, ty);
  const err = angleDiff(want, p.heading);
  return {
    turn: Math.max(-1, Math.min(1, err / 17)),
    altTarget,
    speedTarget: p.turbulence > PLANE.stressTurb ? Math.min(speedTarget, 140) : speedTarget,
  };
}

export function autopilotInput(s) {
  const p = s.plane;
  let plan = planSortie(s);
  // Commitment: a crew that re-plans every radio call flies in circles.
  // Hold the current pickup unless it expired, became infeasible, or a
  // new call is dramatically more urgent than the one we are chasing.
  if (p.mode === 'air' && s.committed && s.committed.kind === 'pickup'
      && plan.kind === 'pickup' && plan.patient !== s.committed.patient) {
    const held = s.calls[s.committed.patient];
    const fresh = s.calls[plan.patient];
    if (held && held.state === 'open' && fresh && fresh.left > held.left - 28) {
      plan = { ...s.committed, reason: `holding course for ${held.name} at ${ATOLLS[held.atoll].name}` };
    }
  }
  if (plan.kind === 'pickup') s.committed = plan;
  else if (p.mode === 'parked') s.committed = null;
  s.planReason = plan.reason;

  // Fuel discipline: top up on the ground for the whole sortie plus
  // reserve; divert airborne only when the gauges say so.
  const sortieFuel = legFuelGal(plan.routeNm || 40);
  const reserve = 24;
  let refuelTo = 0;
  if (p.mode === 'parked' && ATOLLS[p.atoll].fuel && p.fuel < 84) {
    refuelTo = Math.min(PLANE.fuelCapGal, Math.max(sortieFuel + reserve + 10, 92));
  }
  if (p.mode === 'parked') {
    const nothingToDo = plan.kind === 'park' && p.atoll === plan.atoll && s.aboard.length === 0;
    return {
      course: plan.kind === 'drop' ? null : plan.atoll,
      courseDrop: plan.kind === 'drop' ? plan.drop : null,
      refuelTo,
      lean: true,
      action: (!nothingToDo && p.ready) ? 'takeoff' : null,
    };
  }
  if (p.mode === 'roll') return { lean: true };

  // Airborne fuel divert: only with nobody critical aboard.
  const minAboardLeft = s.aboard.length ? Math.min(...s.aboard.map((id) => s.calls[id].left)) : Infinity;
  if (p.fuel < 12 && plan.kind !== 'hospital' && s.aboard.length === 0) {
    const f = nearestFuel(p.x, p.y);
    return { course: f, courseDrop: null, lean: true, ...approachInput(s, f) };
  }

  // Projected-fuel divert: if the target island has no bowser and the
  // gauges will not stretch to the next one after it, refuel first.
  if (plan.kind !== 'drop' && plan.atoll >= 0 && !ATOLLS[plan.atoll].fuel && minAboardLeft > 38) {
    const a = ATOLLS[plan.atoll];
    const f = nearestFuel(a.x, a.y);
    const need = legFuelGal(distNm(p.x, p.y, a.x, a.y) + distNm(a.x, a.y, ATOLLS[f].x, ATOLLS[f].y));
    if (p.fuel < need + 9) {
      const divert = nearestFuel(p.x, p.y);
      s.planReason = `fuel first: bowser at ${ATOLLS[divert].name} before ${a.name}`;
      return { course: divert, courseDrop: null, lean: true, ...approachInput(s, divert) };
    }
  }
  if (plan.kind === 'drop') {
    const d = s.drops[plan.drop];
    const dist = distNm(p.x, p.y, d.x, d.y);
    const mid = (d.altLo + d.altHi) / 2;
    const input = { course: null, courseDrop: plan.drop, lean: p.turbulence < 0.5,
      ...navInput(s, d.x, d.y, mid, dist < 3 ? 122 : 158) };
    if (dist < 0.55 && p.altFt >= d.altLo - 40 && p.altFt <= d.altHi + 40) input.action = 'drop';
    return input;
  }
  return { course: plan.atoll, courseDrop: null, lean: p.turbulence < 0.5, ...approachInput(s, plan.atoll) };
}

function approachInput(s, atollIdx) {
  const p = s.plane;
  const a = ATOLLS[atollIdx];
  const dist = distNm(p.x, p.y, a.x, a.y);
  // Join final at a fix 4.2 nm out, on whichever runway direction
  // faces us; then fly the strip, not the island.
  const dirs = [a.runway, (a.runway + 180) % 360];
  let bestFix = null;
  for (const dir of dirs) {
    const fx = a.x - Math.sin(dir * DEG) * 3.2;
    const fy = a.y - Math.cos(dir * DEG) * 3.2;
    const d = distNm(p.x, p.y, fx, fy);
    if (!bestFix || d < bestFix.d) bestFix = { x: fx, y: fy, d, dir };
  }
  const aligned = Math.abs(angleDiff(p.heading, bestFix.dir)) < 34;
  // Commit to the strip once the fix is abeam or the island is close:
  // orbiting the fix at glide height helps nobody on a stretcher.
  const onFinal = (dist < 3.6 && aligned) || bestFix.d < 1.25 || dist < 2.1;
  const tx = onFinal ? a.x : bestFix.x;
  const ty = onFinal ? a.y : bestFix.y;
  const glide = Math.min(1900, 150 + 340 * dist);
  const altTarget = dist > 6 ? 1900 : glide;
  const speedTarget = dist > 5.5 ? PLANE.cruiseKt : dist > 3.4 ? 140 : dist > 1.4 ? 118 : 100;
  const input = navInput(s, tx, ty, altTarget, speedTarget);
  const gate = gateFor(s, atollIdx);
  if (gate.dist < 0.46 && p.altFt < 320 && p.speedKt < 124 && gate.align < 42) input.action = 'land';
  return input;
}
