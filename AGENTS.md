# Working rules

This repository is a realistic 3D Indian quick-commerce darkstore. Its purpose is to learn about VLMs, VLAs and robot training: first the store, then small tasks in simulation, then robots that do them.

These rules are for everyone who changes it, people and coding agents alike. Read these first too:

- [README.md](README.md): what is in the store, and how to run it
- [docs/guide.md](docs/guide.md): everything it can do, how to change it, and what is in each folder
- [docs/darkstore-plan.md](docs/darkstore-plan.md): research and roadmap
- [docs/3d-build-plan.md](docs/3d-build-plan.md): how the store was built, step by step
- [docs/robot-plan.md](docs/robot-plan.md): the robot that unloads the truck, step by step

## Deliver one step at a time

1. **Plan each phase first.** Write a short plan that splits it into steps of one pull request each. For every step, say what it adds, how, using what, and when it is done.
2. **One pull request per step.** Don't start the next one until the owner says so.
3. **The owner runs every command that changes the history or GitHub.** Coding agents never commit, push, open or merge anything.
4. **At the end of a step, stop and hand over:**
   - commit commands, split into a few tidy commits by topic, where the type check passes on each of them
   - the push command, and a `gh pr create` command that reads the description from a file outside the repository
5. **Give no credit to AI tools** in commits, pull requests or their descriptions. That means no `Co-Authored-By` lines and no "Generated with" lines.
6. **Review the code after every third pull request.** Look at everything since the last review, and fix what it finds before handing over.

Commit messages start with `feat:`, `fix:`, `test:`, `docs:` or `ci:`, and say in plain words what changed. Branches are named the same way, such as `feat/walkthrough`.

## Check everything

Write the necessary tests for whatever you build, and make sure that a new test fails when the thing it checks is broken.

```bash
npm run dev         # opens the store on port 5173
npm run typecheck
npm test            # unit tests
npm run test:robot  # tests of the Python code, after "npm run setup:robot"
npm run test:e2e    # browser tests, which start their own server on port 4173
npm run check       # all four checks
```

Before handing over:

- Everything passes, and no test needs a second try. If a test fails only sometimes, find out why.
- The browser tests also pass in a Linux container, because GitHub's computers have no graphics card and are much slower. Use the `mcr.microsoft.com/playwright` image of the installed version, with `CI=1`, two cores, `--workers=1`, and `--shard=1/3` to `3/3` side by side.
- GitHub's checks stay quick. Each part of the browser tests takes less than three minutes there.
- The store still runs at 60 frames per second at high quality on a computer with a graphics card.

### Browser tests that work on slow computers

- Use the helpers in [tests/e2e/app.ts](tests/e2e/app.ts). Any error in the browser's console fails a test.
- Open as little as possible: one scene or `?empty` instead of the whole store, `quality=low`, and the `SMALL` window.
- Wait for something to happen with `expect.poll` or `toHaveText`, not for a fixed time.
- Move the mouse to a fixed place before starting to walk, and start with the Enter key. Buttons are a little higher or lower on other computers, and the view turns by how far the mouse moves.

## Keep the store useful for robots

- **Everything that moves is a real, separate object** with its own ID, size, weight, balance point, friction and ways to hold it. Nothing that moves is just decoration.
- **Everything can be studied by itself.** A zone, rack, truck, crate or small job opens alone from the address, with the same data as the whole store.
- **Everything can be repeated.** Use `seededRandom` from [src/random.ts](src/random.ts), never `Math.random`.
- **The browser draws with Three.js, and MuJoCo does the physics.** Moving to Unity was considered and decided against.
- **Compare physics with the real world.** Test it against a formula or a measured value, and write down which numbers are estimates.

## Stay close to real life

- Base sizes, weights and ways of working on published facts, with a link in the docs. Say so when something is an estimate. How well materials grip each other, and how the weights of parcels are known, is in [data/measurements.json](data/measurements.json).
- Brands, people and shops are made up. Barcodes start with 20, which is reserved for use inside a shop.
- Link to reference photos, and never add them to the repository. The `reference` folder is ignored by git for this.
- Only add textures, models and fonts whose licence allows it, and list them in [public/textures/CREDITS.md](public/textures/CREDITS.md) or the README. Check the licence of robot models too, because their 3D shapes often have a different one from the code.

## Write code that fits in

- **Units:** metres, kilograms and seconds. Angles are in degrees in `data`, and in radians in the code.
- **Directions:** `x` runs right on the floor plan, `y` runs down it, and `up` is the height.

  | Floor plan | Three.js | MuJoCo |
  |---|---|---|
  | `x` | x | x |
  | `y` | z | -y |
  | `up` | y | z |

- **Data first:** what is in the store belongs in `data`, not in the code. Never edit these files by hand, because scripts write them:

  | File | Written by |
  |---|---|
  | `data/loads.json` | `npm run truck` |
  | `data/piles.json`, `public/models/packets.glb` | `npm run packets` |
  | `data/heaps.json`, `public/models/produce.glb`, `public/textures/produce.webp` | `npm run produce` (needs Blender 5.3) |
  | `docs/floor-plan.svg` | `npm run floor-plan` |

- **No browser in the store's logic:** `src/layout`, `src/parcels` and `src/orders` don't use Three.js or the page, so simulations can use them too.
- **Node runs the scripts without a build step.** It only removes the types, so files that a script loads can't use enums or parameter properties in constructors, and imports end in `.ts`.
- **Python is for the robot:** it lives in `robot`, with its tests in `tests/robot`, and everything above applies to it too.
  - Use Python 3.13, and only the packages in [robot/requirements.txt](robot/requirements.txt), each with a fixed version. Python and Node use the same version of MuJoCo.
  - There is only one truck. Python opens the file that `npm run truck` writes, and reads everything else from `data`.
  - The same start gives exactly the same result. So decide by simulated time, never by the clock, and take random numbers from `np.random.default_rng(seed)`.
  - Parcels that sleep only notice what touches them. Pull or push things, and don't change their place directly.
  - Nothing that a test needs may open a window, because GitHub has no screen.
- **Plain words:** short names and comments in simple British English. A comment explains why, not what.

## Keep the docs up to date

Change the docs in the same pull request as the code. The README stays a short front page, and details go in the guide. [tests/unit/guide.test.ts](tests/unit/guide.test.ts) checks that the guide's links, scenes, cameras and numbers are right.
