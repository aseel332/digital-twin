# Darkstore

A realistic 3D Indian quick-commerce darkstore, built for learning VLMs, VLAs and robot training.

So far you can walk through a realistic 26 m x 15 m store in first person, lit by its own tube lights, with 109 rack bays and a scannable label for each of the 1,899 shelf locations. It is stocked with 500 made-up Indian products, from boxes and bottles to slumped piles of dal, atta and chips. Among them stand cardboard trays, stacked cartons, crates, stools and paper signs. The bulky area has pallets with 25 kg sacks of rice and atta, cases of water and large water jars. Three cold rooms hold loose vegetables in blue bins, milk pouches, and frosty shelves of ice cream and frozen food. Tables and the truck are still plain blocks at real scale. The [3D build plan](docs/3d-build-plan.md) lists what comes next, and the [research and roadmap](docs/darkstore-plan.md) explains why.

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
| Click | Show the details of whatever is at the white dot |
| Shift | Go faster |
| Esc | Release the mouse |

The corner shows the frame rate, the zone you are in, and your position in metres, using the same x and y as the floor plan.

## Zoom into one part

Use the **Open** menu on the start screen to open a zone, the truck or a crate by itself. You can also put any ID from the layout in the address:

- `http://localhost:5173/?scene=packing` opens the packing zone
- `http://localhost:5173/?scene=truck` opens the truck
- `http://localhost:5173/?scene=A1-002` opens rack bay 2 in aisle A1

## Practise one job

Three small scenes show a rack bay or a room with a job to do. The goal is written at the top of the screen, and a green outline marks the shelf location it is about. There is nobody to do the job yet: these are the first practice scenes for the robots.

- `http://localhost:5173/?scene=shelf-picking` moves packets of dal from a shelf to a crate
- `http://localhost:5173/?scene=shelf-restocking` puts new boxes of noodles behind the old ones
- `http://localhost:5173/?scene=cold-room-picking` picks loose tomatoes from a bin in the produce cold room, and weighs them

They come from [data/tasks.json](data/tasks.json), which sets the bay or room, the marked location, how many products are there to begin with, and the things to use.

## Look through fixed cameras

Pick one of 18 cameras from the start screen, or put its ID in the address. The same views can be compared again after every change.

- `http://localhost:5173/?camera=corridor` looks down the corridor
- `http://localhost:5173/?camera=shelves` looks at stocked shelves. Click any product to see its details.
- `http://localhost:5173/?camera=packets` looks at piles of soft packets
- `http://localhost:5173/?camera=photo` stands where the photographer stood in the [real Blinkit aisle photo](docs/darkstore-plan.md) that aisle A1 is based on
- `http://localhost:5173/?camera=aisle-4` looks down aisle A4. Aisles A2 and A3 have cameras too.
- `http://localhost:5173/?camera=bulky` looks at the pallets of sacks and water
- `http://localhost:5173/?camera=vegetables` and `?camera=freezer` stand where the photographers stood in the [real cold room photos](docs/darkstore-plan.md) that the produce room and freezer are based on. The cameras `produce` and `chiller` show more of those rooms.
- `http://localhost:5173/?camera=label` looks at a shelf label from 20 cm away, close enough to scan its QR code
- `http://localhost:5173/?camera=aisle&empty` shows the building without anything in it

## Choose the quality

The app picks the quality by itself. Add `quality` to the address to choose:

| Quality | Light | Best for |
|---|---|---|
| `?quality=high` | Measured from every tube light, with reflections and soft contact shadows | Any computer with a graphics card (default) |
| `?quality=medium` | Measured less finely, with reflections but no contact shadows | Older laptops |
| `?quality=low` | Even light everywhere, with half the pixels and no tiny parts such as bolts | Computers without a graphics card, such as CI machines |

## Read a shelf label

Every shelf location has its own code, printed on its label as text, a barcode and a QR code. `L0-A1-002-03-C` means:

| Part | Meaning |
|---|---|
| `L0` | Ground floor |
| `A1-002` | Aisle A1, bay 2 |
| `03` | Third shelf from the floor |
| `C` | Right-hand third of the shelf, when facing it (`A` is the left) |

Pallets in the bulky area have the same kind of label on their front edge. `L0-B1-004-01-A` is pallet 4 there, and a pallet has only a first level. Some pallets are shared by two products, `A` on the left and `B` on the right.

## Look at a product

Click a product to see its place, size, weight, friction and price, and the ways a robot could hold it. A white outline marks it, with blue dots for a suction cup, pink dots for the two fingers of a gripper and green dots for two hands. Crates, cartons, stools, trays and signs can be clicked too. The grips are worked out from each product's shape and weight, and are starting guesses to test in simulation later.

Some shelves are nearly empty and a few have sold out, as in a busy store. Add `seed` to the address, such as `?seed=2`, to fill them differently. The same seed always gives exactly the same shelves, so an experiment can be repeated.

## Look at soft packets

Soft packets fill most of a real store, and they are the hardest things for a robot to pick up: each one is bent differently and leans on its neighbours. Every pile here comes from a simulation. It fills bags of film that can crumple but not stretch, drops them onto a shelf, and lets them settle.

There are three piles for each of the four small kinds of packet and two for each of the two large sacks. Every pile can also be turned around. The details of a packet list every other packet that it lies on, which tells you what has to be lifted first.

The simulation takes about half a minute on a fast laptop, so its results are saved in the repository. Run it again after changing the `film` of a pack in `data/products.json`:

```bash
npm run packets   # writes data/piles.json and public/models/packets.glb
npm test          # checks that packets keep their contents and don't sink into each other
```

## Look at fruit and vegetables

The produce room has 46 kinds of fruit and vegetables: loose ones in blue bins, large ones on open shelves, and others in nets and clear bags. No two pieces are quite the same size, shape or colour, so a robot can't pick them all in the same way. Click one to see how far apart the fingers of a gripper have to be, and which other pieces it lies on.

Every kind has two heaps that were dropped into place in a simulation. A shelf that is partly sold has the top of its heap taken off. The simulation takes about a minute and a half, so its results are saved in the repository too. It needs [Blender](https://www.blender.org) 5.3. Run it again after changing anything in `scripts/produce`:

```bash
npm run produce   # writes data/heaps.json, public/models/produce.glb and public/textures/produce.webp
npm test          # checks that heaps stay in their bin, rest on something and don't stick through the shelf
```

The shapes of eight kinds come from scans of real ones, which the script downloads the first time. The others are made by the script itself. If a kind has a new size, copy it to `data/products.json`.

## Change the products

Everything on the shelves comes from [data/products.json](data/products.json), in metres and kilograms:

- `packs` describes each kind of packaging: its shape, friction, balance point, how much weight it can carry, and whether it is fragile or has to stay upright. Soft packets also have the size of their empty bag and how much it holds, and `woven` marks the plastic cloth of large sacks.
- `products` lists the products, with their size, weight, price, colours and shelf locations. `sales` is how many are sold in a day, and `holds` says what is inside a case.

To add a product without choosing its place, leave its `locations` empty and run:

```bash
npm run shelve   # gives it free places on the racks
```

Best sellers go nearest packing, heavy products go on the lower shelves, and new products of one category stay together. Products that already have a place don't move. The racks are full now, so first take a few places away from other products of the same category.

The brands are made up, and the barcodes start with 20, which is reserved for use inside a shop. Run `npm test` after editing. It checks that every product fits its shelf without overlapping anything.

## Change the store

Everything in the store comes from [data/layout.json](data/layout.json), in metres. That includes the doors, beams, pipes, lights, cameras and shelf heights, and everything that can be moved:

- `types` gives crates, cartons and stools their size, weight, friction, balance point and how much they can carry.
- `objects` in a zone puts them somewhere. `turn` turns them, in degrees, `holds` says which products are in a carton, and `bins` names the places on a pallet.
- `racks` lists the bays with cardboard trays or blue bins, the aisles with paper signs, and the unopened cartons that wait on a shelf.

After editing it, run:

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

Surface textures are free CC0 files. Their sources are in [public/textures/CREDITS.md](public/textures/CREDITS.md). Product labels use the [Baloo 2](https://github.com/EkType/Baloo2) font, and the names on the blue bins use [Kalam](https://github.com/itfoundry/kalam), both under the SIL Open Font License 1.1.
