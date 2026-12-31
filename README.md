# NorthRoad

NorthRoad is an independent driving-game adaptation of the Longway codebase, targeting Iran's Karaj–Chalus road corridor and a Peugeot 207.

## Current development state

- Three.js browser driving systems and Vite build are retained as the technical base.
- The route chapters now follow Karaj, Karaj Dam, Asara, Gachsar, Dizin, Kandovan Tunnel, Siah Bisheh, Hezar Cham, Hoseinabad, Valiabad, Marzanabad, Chalus and the Caspian Sea.
- Humid-forest and river-corridor influence masks are provisional procedural cues, not surveyed geographic data.
- Weather state and lighting progress from sunshine through cloud, rain, mountain mist, clearing, sunset, blue hour and night.
- The original Targa model remains in the source; Peugeot 207 integration is not complete.
- The procedural route retains the source project's 32.4 km loop and legacy terrain. This is not yet a geographically accurate reconstruction of the entire real road.

## Run locally

Requires Node.js 22+ and npm:

```sh
npm ci
npm run dev
```

Build and test:

```sh
npm run build
npm test
```

The game is driving-only; there is no walk-on-foot mechanic.
