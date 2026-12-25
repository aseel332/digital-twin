# Darkstore

A realistic 3D Indian quick-commerce darkstore, built for learning VLMs, VLAs and robot training.

So far you can walk through the whole 26 m x 15 m store in first person, built from plain blocks at real scale. The [3D build plan](docs/3d-build-plan.md) lists what comes next, and the [research and roadmap](docs/darkstore-plan.md) explains why.

## Run it

You need Node.js 22.18 or newer.

```bash
npm install
npm run dev
```

Click the page to start walking.

| Control | Action |
|---|---|
| W A S D or arrow keys | Move |
| Mouse | Look around |
| Shift | Go faster |
| Esc | Release the mouse |

The corner shows the frame rate, the zone you are in, and your position in metres, using the same x and y as the floor plan.

## Zoom into one part

Use the **Open** menu on the start screen to open a zone, the truck or a crate by itself. You can also put any ID from the layout in the address:

- `http://localhost:5173/?scene=packing` opens the packing zone
- `http://localhost:5173/?scene=truck` opens the truck
- `http://localhost:5173/?scene=A1-002` opens rack bay 2 in aisle A1

## Change the store

Everything in the store comes from [data/layout.json](data/layout.json), in metres. After editing it, run:

```bash
npm run floor-plan   # redraws docs/floor-plan.svg
npm test             # checks that nothing overlaps and everything can be reached
```

## Check it

```bash
npx playwright install --no-shell chromium   # first time only
npm run check
```

This runs the type check, the unit tests and the browser tests. GitHub runs the same checks on every pull request.
