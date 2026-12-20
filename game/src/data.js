// Second Watch — the archipelago, the night roster, and every tuning
// number the simulation reads. One air ambulance, two stretchers, nine
// atolls, a squall front walking across the chart, and fourteen people
// who need a hospital before their clock runs out.

export const NIGHT_MINUTES = 372; // 23:54 midnight briefing to 06:06 dawn stand-down
export const START_CLOCK = 23 * 60 + 54;

export const PLANE = {
  cruiseKt: 188,
  slowKt: 96,
  stallKt: 74,
  maxKt: 196,
  climbFpm: 1150,
  sinkFpm: 1400,
  ceilingFt: 5200,
  turnDegPerSec: 3.8,
  fuelCapGal: 96,
  burnRichGalMin: 1.38,
  burnLeanGalMin: 1.02,
  bowserGalMin: 18,
  stressKt: 148,
  stressTurb: 0.58,
  stretchers: 2,
  loadMinutes: 0.9,
  unloadMinutes: 0.7,
  turnMinutes: 0.5,
};

// x/y in nautical miles on the dispatch chart, origin at Kestrel.
// runway = heading of the strip; hospital and fuel are the services
// a crew actually plans a night around.
export const ATOLLS = [
  { name: 'Kestrel',  x: 0, y: 0,    runway: 40,  hospital: true,  fuel: true,  pop: 4200, hue: 152 },
  { name: 'Marrow',   x: -22, y: 15,   runway: 115, hospital: false, fuel: true,  pop: 900,  hue: 168 },
  { name: 'Tern',     x: 18, y: 20,   runway: 75,  hospital: false, fuel: false, pop: 640,  hue: 140 },
  { name: 'Brine',    x: 34, y: -4,   runway: 160, hospital: false, fuel: false, pop: 780,  hue: 176 },
  { name: 'Hollow',   x: 12, y: -25,  runway: 25,  hospital: false, fuel: false, pop: 510,  hue: 132 },
  { name: 'Saffron',  x: -5, y: -34,  runway: 95,  hospital: true,  fuel: true,  pop: 3100, hue: 44 },
  { name: 'Pike',     x: -32, y: -16,  runway: 55,  hospital: false, fuel: true,  pop: 720,  hue: 188 },
  { name: 'Lowen',    x: -38, y: 5,    runway: 130, hospital: false, fuel: false, pop: 460,  hue: 158 },
  { name: 'Vesper',   x: 29, y: 32,   runway: 10,  hospital: false, fuel: false, pop: 590,  hue: 122 },
];

export const HOSPITALS = ATOLLS.map((a, i) => (a.hospital ? i : -1)).filter((i) => i >= 0);
export const FUEL_STOPS = ATOLLS.map((a, i) => (a.fuel ? i : -1)).filter((i) => i >= 0);

// Fourteen patients. `call` is the minute their radio call lands,
// `window` the minutes the hospital gives them from that call before
// the case is lost. Acuity 3 is a red tag: worth more, forgives less.
export const PATIENTS = [
  { name: 'Ana',    atoll: 'Tern',    call: 2,   window: 118, acuity: 2, note: 'crushed hand, cannery press' },
  { name: 'Boro',   atoll: 'Marrow',  call: 9,   window: 132, acuity: 1, note: 'fever, clinic out of fluids' },
  { name: 'Celia',  atoll: 'Brine',   call: 26,  window: 104, acuity: 3, note: 'postpartum bleed, stable for now' },
  { name: 'Dain',   atoll: 'Hollow',  call: 44,  window: 126, acuity: 2, note: 'broken femur, splinted' },
  { name: 'Eska',   atoll: 'Lowen',   call: 63,  window: 112, acuity: 2, note: 'asthma, nebuliser failing' },
  { name: 'Fenn',   atoll: 'Vesper',  call: 82,  window: 108, acuity: 3, note: 'chest pain, fisherman, 61' },
  { name: 'Gaia',   atoll: 'Pike',    call: 104, window: 128, acuity: 1, note: 'dehydration, twin pregnancy' },
  { name: 'Hollis', atoll: 'Tern',    call: 126, window: 100, acuity: 3, note: 'head injury, boat winch' },
  { name: 'Iona',   atoll: 'Brine',   call: 148, window: 122, acuity: 2, note: 'appendix, surgeon waiting' },
  { name: 'Jaspar', atoll: 'Marrow',  call: 170, window: 116, acuity: 2, note: 'burns, generator fire' },
  { name: 'Kira',   atoll: 'Hollow',  call: 194, window: 106, acuity: 3, note: 'sepsis, antibiotics aboard' },
  { name: 'Lio',    atoll: 'Vesper',  call: 218, window: 124, acuity: 1, note: 'dislocated shoulder, child' },
  { name: 'Maren',  atoll: 'Lowen',   call: 244, window: 110, acuity: 2, note: 'stroke window, thrombolytic' },
  { name: 'Nils',   atoll: 'Pike',    call: 272, window: 118, acuity: 2, note: 'snakebite, antivenom aboard' },
];

// Three supply drops: a lit ring over a reef village, no landing.
// Cross the ring inside its altitude band and the crate goes away.
export const DROPS = [
  { name: 'Reeflight insulin',  x: 9, y: 11,  altLo: 300, altHi: 720, call: 18,  window: 210 },
  { name: 'Kestrel blood box',  x: -17, y: -9, altLo: 240, altHi: 640, call: 96,  window: 220 },
  { name: 'Vesper radio cells', x: 24, y: 25,  altLo: 360, altHi: 820, call: 190, window: 170 },
];

export const SCORE = {
  savedBase: 215,
  savedAcuity: 42,
  savedMinuteLeft: 0.55,
  drop: 165,
  greased: 16,
  firm: 4,
  hard: -55,
  lost: -130,
  damagePoint: -4,
  goAround: -9,
};

export function atollIndex(name) {
  return ATOLLS.findIndex((a) => a.name === name);
}

export function distNm(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

export function nearestHospital(x, y) {
  let best = HOSPITALS[0];
  let bestD = Infinity;
  for (const i of HOSPITALS) {
    const d = distNm(x, y, ATOLLS[i].x, ATOLLS[i].y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

export function nearestFuel(x, y) {
  let best = FUEL_STOPS[0];
  let bestD = Infinity;
  for (const i of FUEL_STOPS) {
    const d = distNm(x, y, ATOLLS[i].x, ATOLLS[i].y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// Minutes to fly a leg the way this aeroplane actually flies it:
// accelerate, cruise, descend, join final, roll out. The dispatcher
// plans with this, so its promises match the sim's stopwatch.
export function legMinutes(nm) {
  if (nm < 0.5) return 2.2;
  const cruise = (nm / PLANE.cruiseKt) * 60;
  return cruise + 2.6; // climb, final join, rollout, taxi to the apron
}

export function legFuelGal(nm, lean = true) {
  const burn = lean ? PLANE.burnLeanGalMin : PLANE.burnRichGalMin;
  return legMinutes(nm) * burn + 2.5;
}
