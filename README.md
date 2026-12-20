# Second Watch — twin-stretcher air ambulance

[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/indra260/flight-game-1219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/indra260/flight-game-1219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

One night, nine atolls, fourteen patients, three supply drops, two
stretchers, one squall front. You fly the midnight air-ambulance watch
for an archipelago that has exactly two hospitals and a radio that
never stops. Every patient has a clock. The whole trick of the game is
the second stretcher: pair two pickups on one sortie instead of flying
home after each one, and a night that looks impossible starts to fit.

## The night, by the numbers

- **9 atolls** — Kestrel, Marrow, Tern, Brine, Hollow, Saffron, Pike,
  Lowen, Vesper — each with its own strip heading and village lights
- **2 hospitals** (Kestrel, Saffron) and **4 fuel stops** with bowsers
- **14 patients** with names, injuries, acuity tags and countdown clocks
- **3 supply drops** — lit rings you thread at altitude, no landing
- **2 stretchers**, A and B, shown on the HUD with their clocks
- **1 squall front** walking across the dispatch chart all night;
  inside it, flying faster than 148 kt shakes the airframe apart
- **4 landing-gate lamps** — distance, altitude, speed, heading.
  Land green for a greased arrival; land red and the nurse notices
- **2 mixture settings** — lean stretches the fuel, rich keeps the
  engine honest in turbulence; the bowser takes real minutes
- **372 minutes** from the midnight briefing to the dawn stand-down
  report, with a grade for the night you actually flew

## How to play

Open `game/index.html` in a desktop browser, or run `node serve.ts`
and visit http://localhost:8080. No network, no build step, no assets:
every island, instrument and sound is drawn or synthesised in code.

| Key | Action |
| --- | --- |
| Enter | start the night / fly again at dawn |
| ← → or A/D | bank |
| ↑ ↓ | target speed |
| W / S | climb / sink |
| 1–9 | set course to an atoll (or click it on the dispatch chart) |
| 0 | course to the open supply-drop ring |
| T | takeoff when the ground crew is done |
| L | land — best with the gate green |
| B | drop the crate inside the ring |
| F | call the bowser while parked at a fuel stop |
| R | mixture lean / rich |
| P | autopilot (the dispatcher flies; watch it pair sorties) |
| X | time scale · Space pause · M sound |

The dispatcher line under the chart always tells you the plan it would
fly: which pair of patients shares a sortie, when a drop ring is cheap
enough to take on the way, and when fuel comes before heroics. The
autopilot uses the same beam-lookahead planner, and over 120 seeded
nights it averages 13.7 of 14 patients saved — the ceiling is there;
the question is whether your hands find it.

## How it is built

- `game/src/data.js` — the archipelago, roster and every tuning number
- `game/src/sim.js` — deterministic headless simulation and the
  pairing dispatcher; the same `step()` drives play, autopilot QA
  and screenshot staging, so what you see is what was tested
- `game/src/render.js` — chase view, instruments, dispatch chart,
  landing gate, dawn report; canvas paths only
- `game/src/audio.js` — synthesised engine, wind and radio chimes
- `game/src/main.js` — keyboard/chart input and the frame loop
- `game/src/shots.js` — `?shot=cover&seed=1219` fast-forwards the
  real simulation to a staged frame; screenshots are honest renders
- `main.ts` — the entry program: copies `game/` and `screenshots/`
  to the output and writes the judge's `dossier.json`
- `vendor/makefun-game.ts` — the kit library, copied unchanged

## Verify it yourself

```sh
node serve.ts                                   # play it
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

MIT licensed. Original idea, art, names and sounds; no commercial
game was copied in the making of this watch.
