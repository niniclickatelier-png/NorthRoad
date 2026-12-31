# NorthRoad

NorthRoad is a driving-game prototype for the Karaj–Chalus corridor in northern Iran, adapted from the open-source Longway browser game.

## Current development state

- Browser engine: Three.js / WebGPU, built with Vite.
- The active route has 13 named stops from Karaj to the Caspian Sea.
- The alpine snow band and glacier-region stream are disabled; the corridor uses a continuous woodland asset pass and a broader, rounded procedural tree silhouette.
- A procedural, Peugeot 207-inspired five-door hatchback is now connected to the existing steering, suspension, chase-camera and cockpit anchors. It is a blockout model, not an accurate factory 3D scan.
- Weather and lighting transition along the route from sunshine through cloud, rain, mountain mist, clearing, sunset, blue hour and night.
- The landscape remains a procedural adaptation of Longway terrain. It is not yet a surveyed reconstruction of the real road, and some underlying rock/landform geometry still comes from the source project.

## Run locally

Requires Node.js 22+ and npm:

```sh
npm ci
npm run dev
```

Build and focused NorthRoad regressions:

```sh
npm run build
node --test tests/northroad-corridor.test.mjs tests/route-assets.test.mjs tests/weather.test.mjs tests/peugeot207.test.mjs
```

The game is driving-only; there is no walk-on-foot mechanic. All active work goes to `development`; `main` is kept as the initial repository landing page.
