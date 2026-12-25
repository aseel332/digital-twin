# Darkstore

A realistic 3D Indian quick-commerce darkstore, built for learning VLMs, VLAs and robot training.

So far you can walk around an empty 26 m x 15 m floor in first person. The [3D build plan](docs/3d-build-plan.md) lists what comes next, and the [research and roadmap](docs/darkstore-plan.md) explains why.

## Run it

You need Node.js 22.12 or newer.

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

The corner shows the frame rate and your position in metres, using the same x and y as the floor plan.

## Check it

```bash
npx playwright install --no-shell chromium   # first time only
npm run check
```

This runs the type check, the unit tests and the browser tests. GitHub runs the same checks on every pull request.
