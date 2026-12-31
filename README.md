# NorthRoad

Independent driving-game adaptation of Longway for the Karaj–Chalus road corridor in Iran.

## Development snapshot

- Project version: 0.1.0-alpha.3
- Active branch: development
- Engine: Three.js / WebGPU with browser fallback
- Build tool: Vite
- The current procedural route is adapted as a work in progress. It is not yet a surveyed reconstruction of the real road.
- The source Targa vehicle is still present; Peugeot 207 integration is not yet complete.
- Production browser build is not yet verified.

## Run locally

Requires Node.js 22+ and npm.

```bash
npm ci
npm run dev
```

```bash
npm run build
npm test
```

NorthRoad is independent from THE LAST WAYPOINT and Sookhtino. The upstream Longway repository is not modified.
