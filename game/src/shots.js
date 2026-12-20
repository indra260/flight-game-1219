// Screenshot staging: ?shot=<name>&seed=1219 fast-forwards the real
// simulation under autopilot to a chosen tick, then holds that frame.
// Every screenshot in the entry is a render of this exact code path.

import { createNight, step, autopilotInput } from './sim.js';

// Ticks chosen from a seed-1219 scan: each frame must show the game
// doing its job, not posing for it.
export const SHOT_TICKS = {
  cover: 9960,    // Fenn + Hollis aboard, gate GREEN on final for Kestrel
  dispatch: 7580, // three open calls on the chart, Eska aboard
  front: 5940,    // inside the squall, turbulence pegged, Lowen ahead
  dawn: 20680,    // 13 saved, Nils aboard, first light on Saffron
  brief: 0,
};

export function shotFromUrl(search) {
  const params = new URLSearchParams(search);
  const name = params.get('shot');
  if (!name || !(name in SHOT_TICKS)) return null;
  const seed = Number(params.get('seed') || 1219);
  const tick = params.has('tick') ? Number(params.get('tick')) : SHOT_TICKS[name];
  return { name, seed, tick };
}

export function stageShot(shot) {
  const s = createNight(shot.seed);
  if (shot.name === 'brief') return s;
  s.phase = 'flying';
  for (let i = 0; i < shot.tick && !s.over; i++) {
    step(s, autopilotInput(s));
    s.events.splice(0);
  }
  return s;
}
