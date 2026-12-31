# Guide to the store

How to walk around the 3D store, look closely at any part of it, and change it.

## Walk around

Start the app as the [README](../README.md) says. Your browser opens the store, which takes a few seconds, because the light of every lamp is measured first. Click the page to start walking.

| Control | Action |
|---|---|
| W A S D or arrow keys | Move |
| Mouse | Look around |
| Click | Show the details of whatever is at the white dot |
| O | Open the selected parcel or bag by itself |
| Shift | Go faster |
| Esc | Release the mouse and show the start screen again |

The corner shows the frame rate, the zone you are in, and your position in metres, using the same x and y as the [floor plan](floor-plan.svg).

Everything can be opened from the start screen. It can also be put in the address, so that you can come back to it later. Settings are joined with `&`, as in `?scene=truck&quality=low`.

## Take the tour

Click **Take the guided tour** on the start screen, or open `http://localhost:5173/?tour`. It takes three and a half minutes, follows the goods from the truck to the riders, and stops at 15 places to tell what happens there.

| Control | Action |
|---|---|
| Next, or the right arrow key | Go straight to the next stop |
| Back, or the left arrow key | Go straight to the one before |
| Pause, or the space bar | Stand still, and go on again |
| Click on anything | Show its details |

The stops are in [data/tour.json](../data/tour.json): where to stand, what to look at, and the text. The way between them is not written down. The tour finds it by itself, around everything that stands there, so it still works after something is moved. The truck fills its door, so there the picture goes dark for a moment and continues inside.

If your computer is set to show less movement, the tour goes from stop to stop without the walks.

## Zoom into one part

Use the **Open** menu on the start screen to open a zone, the truck or a crate by itself. You can also put any ID from the layout in the address:

- `http://localhost:5173/?scene=packing` opens the packing zone
- `http://localhost:5173/?scene=truck` opens the truck, seen from its open back
- `http://localhost:5173/?scene=rice-sack-1` opens one sack from the truck
- `http://localhost:5173/?scene=trolley-1` opens a loaded trolley, and `?scene=returns` the room for damaged and expired goods
- `http://localhost:5173/?scene=A1-002` opens rack bay 2 in aisle A1

## Practise one job

Seven small scenes follow the goods through the store, from the truck to the pigeonholes, with one job in each. The goal is written at the top of the screen, and a green outline marks what it is about. There is nobody to do the job yet: these are the first practice scenes for the robots.

- `http://localhost:5173/?scene=shelf-picking` moves packets of dal from a shelf to a crate
- `http://localhost:5173/?scene=shelf-restocking` puts new boxes of noodles behind the old ones
- `http://localhost:5173/?scene=cold-room-picking` picks loose tomatoes from a bin in the produce cold room, and weighs them
- `http://localhost:5173/?scene=truck-unloading` brings a carton out of a load that shifted on the way, with other parcels on top of it
- `http://localhost:5173/?scene=crate-unpacking` moves four bottles from a crate of mixed products to an empty one
- `http://localhost:5173/?scene=bagging` packs an order of 10 items into a paper bag, with heavy things at the bottom
- `http://localhost:5173/?scene=pigeonhole-drop-off` puts a packed bag into the right pigeonhole, between two others

They come from [data/tasks.json](../data/tasks.json), which sets the place, what is marked, how many products or which load is there to begin with, and the things to use.

## Look through fixed cameras

Pick a camera from the start screen, or put its ID in the address. There are 28 fixed views, which can be compared again after every change:

- `http://localhost:5173/?camera=corridor` looks down the corridor
- `http://localhost:5173/?camera=shelves` looks at stocked shelves. Click any product to see its details.
- `http://localhost:5173/?camera=packets` looks at piles of soft packets
- `http://localhost:5173/?camera=photo` stands where the photographer stood in the [real Blinkit aisle photo](darkstore-plan.md) that aisle A1 is based on
- `http://localhost:5173/?camera=aisle-4` looks down aisle A4. Aisles A2 and A3 have cameras too.
- `http://localhost:5173/?camera=bulky` looks at the pallets of sacks and water
- `http://localhost:5173/?camera=vegetables` and `?camera=freezer` stand where the photographers stood in the [real cold room photos](darkstore-plan.md) that the produce room and freezer are based on. The cameras `produce` and `chiller` show more of those rooms.
- `http://localhost:5173/?camera=receiving` looks over the area where parcels arrive. The cameras `truck-door`, `checking`, `trolleys`, `returns`, `staff` and `staff-notices` show more of the back rooms.
- `http://localhost:5173/?camera=packing` looks over the packing tables, and `packing-station` at one of them. The cameras `pigeonholes` and `riders-side` show both sides of the pigeonholes, and `pickup`, `rider-door` and `street` the riders' area.
- `http://localhost:5173/?camera=label` looks at a shelf label from 20 cm away, close enough to scan its QR code
- `http://localhost:5173/?camera=aisle&empty` shows the building without anything in it

The other eight are the store's own security cameras. They show what a robot or a VLM would get to see in a real store: wide pictures from high up. The same eight are on the screen in the staff room.

| Address | Watches |
|---|---|
| `?camera=cctv-yard` | The truck yard |
| `?camera=cctv-receiving` | The area where parcels arrive |
| `?camera=cctv-aisle-1` and `?camera=cctv-aisle-3` | Two aisles, from above |
| `?camera=cctv-freezer` | The freezer |
| `?camera=cctv-packing` | The packing tables |
| `?camera=cctv-pickup` | The riders' side of the pigeonholes |
| `?camera=cctv-front` | The parked two-wheelers and the street |

## Choose the quality

The app picks the quality by itself. Choose another one from the **Quality** menu on the start screen, or put it in the address:

| Quality | Light | Best for |
|---|---|---|
| `?quality=high` | Measured from every tube light, with reflections and soft contact shadows | Any computer with a graphics card (default) |
| `?quality=medium` | Measured less finely, with reflections but no contact shadows | Older laptops |
| `?quality=low` | Even light everywhere, with half the pixels and no tiny parts such as bolts | Computers without a graphics card, such as CI machines |

If the picture stays below 30 frames per second for a few seconds, a note in the corner offers the next lower quality.

## Look at parcels in a truck

The truck can be loaded in four ways, from easy to hard. Choose one from the **Truck load** menu on the start screen, or put it in the address:

| Address | Load |
|---|---|
| `?scene=truck&load=tidy` | The same crates in straight stacks |
| `?scene=truck&load=mixed` | All seven kinds of parcels, with heavy things at the bottom (default) |
| `?scene=truck&load=shifted` | A mixed load after hard braking, sharp turns and potholes |
| `?scene=truck&load=messy` | Packed without care: heavy on light, with blocked parcels |

Each has five loads. Add `seed`, from 1 to 5, to choose one.

Click a parcel to see its size, weight and balance point, how to hold it, what it rests on, and what lies on top and has to come off first. Press O to take it out and look at it by itself. Crates and cartons are then open, and everything in them is a separate object that can be clicked too.

Two trolleys in the receiving area carry parcels as well: `?scene=trolley-1` has dry goods and `?scene=trolley-2` has cold ones. Any parcel on them can be opened by itself too.

No parcel is placed by hand. The products were dropped into their crates and the parcels were loaded into the truck in [MuJoCo](https://mujoco.org), a physics simulator that is often used for robots, and everything came to rest under gravity. The shifted loads were also driven around, and the trolleys were pushed forwards, backwards and sideways. Damaged and expired goods were thrown into their crates instead of packed. A load is only saved once every parcel in it lies still.

Things grip each other equally in every direction, and slide only when the pull is stronger than [their grip](#weigh-and-tilt-real-parcels). Crates have a foot that fits into the rim of the one below, so a stack only comes apart when the top crate is lifted first. Hands and hooks fit through the holes in their sides. Tests compare falling, sliding and tipping with their formulas.

The results are saved in the repository. Run the simulation again, which takes about five minutes, after changing [data/parcels.json](../data/parcels.json), [data/measurements.json](../data/measurements.json), or the size or weight of a product:

```bash
npm run truck   # writes data/loads.json
npm test        # checks that tidy loads stay standing, trolleys keep their load and everything fits
```

[data/parcels.json](../data/parcels.json) lists the sorts of parcels, what crates can be packed with, and how many of each a truck or trolley carries. The parcels in `truck-unloading` have to be chosen again in [data/tasks.json](../data/tasks.json) if the loads change, and `npm test` says so.

You can also save a truck, a trolley or a crate as a MuJoCo file, to use in your own simulations. With a seed from 1 to 5, it is exactly the one in the store. Any other seed works too, but has to be loaded first, which can take a few minutes:

```bash
npm run truck -- shifted 2    # writes exports/shifted-2.xml
npm run truck -- shifted 57   # writes exports/shifted-57.xml, which is not in the store
npm run truck -- dry 12       # writes exports/dry-12.xml, a loaded trolley
npm run truck -- snacks-2     # writes exports/snacks-2.xml, a crate with every packet loose in it
npm run truck -- order-7462-bag   # writes exports/order-7462-bag.xml, a paper bag with an order in it
```

MuJoCo can't store how well each pair of materials grips. So some parcels are in the file twice or more, in the same place, and each copy only touches some of the others. The extra ones weigh nothing, and are in group 3, which viewers hide.

Sacks and soft packets are stiff in these files. They keep the shape that they settled into, and don't sag when they are lifted.

## Pull parcels around

The store only shows where everything came to rest. The same trucks also open in MuJoCo's own window, where the physics runs live and you can pull parcels out with the mouse. This is where the robot is going to work.

You need [Python 3.13](https://www.python.org/downloads/) and a Mac:

```bash
npm run setup:robot         # first time only, takes about 150 MB
npm run live                # a mixed load
npm run live -- shifted 3   # any other load of the store
```

| Mouse | Action |
|---|---|
| Double-click | Pick a parcel |
| Ctrl, and drag with the right button | Lift it, or move it sideways |
| Ctrl and Shift, and drag with the right button | Pull it out of the truck |
| Ctrl, and drag with the left button | Turn it |
| Drag, or scroll | Look around, or come closer |

The mouse pulls harder on heavier things, so it also lifts what a robot couldn't.

At first, only the parcels in the front 1.2 m can move. The darker ones behind them are fixed, because simulating all of them takes longer than real time. Once something moves that they could be touching, the next 60 cm are let go. What lies still falls asleep, and wakes up when something touches it. The corner of the window says how many parcels are free, and how fast the simulation runs.

Your own Python code can use the same truck. Start it from the main folder with `robot/.venv/bin/python`:

```python
from robot.truck import Truck, write_truck

truck = Truck(write_truck("mixed", 1))
for _ in range(250):  # one second
    truck.step()
print(truck.names[0], truck.extents()[0])
```

On Linux, `robot/.venv/bin/python -m robot.live` should open the window, but nobody has tried it yet.

## Weigh and tilt real parcels

How well two things grip each other depends on both of them. [data/measurements.json](../data/measurements.json) has a number for each pair of materials. At 0.5, something slides once it is pushed sideways with half of its weight. These are the ones in the truck:

| | Truck floor | Crate | Carton | Sack | Pack in film | Insulated box |
|---|---|---|---|---|---|---|
| **Crate** | 0.2 | 0.2 | 0.34 | 0.4 | 0.2* | 0.2* |
| **Carton** | 0.5 | 0.34 | 0.5 | 0.34* | 0.3* | 0.4* |
| **Sack** | 0.4 | 0.4 | 0.34* | 0.34 | 0.3* | 0.34* |
| **Pack in film** | 0.3 | 0.2* | 0.3* | 0.3* | 0.3 | 0.3* |
| **Insulated box** | 0.4* | 0.2* | 0.4* | 0.34* | 0.3* | 0.4* |

Numbers with a star are estimates, and the others were published. Pairs that nobody has measured grip as well as the slipperier of the two does on itself. The file also says how the weight of each parcel is known.

You can replace any of them with your own, using a kitchen scale, a board and a tape measure:

1. **Cover the board** with the other material, such as a flattened carton, and put the parcel on it.
2. **Raise one end slowly** until the parcel slides, and hold the board there.
3. **Divide** the height of the raised end by the length along the floor. If it is 30 cm high and 87 cm long, the grip is 0.34.
4. **Do it five times**, and take the average.
5. **Write it down** in the file, with `"basis": "measured"` and a few words in `about` on what you tested. A new weight goes into `data/layout.json` or `data/products.json`, and a new grip into the table above too.

Then run `npm run truck`, `npm test` and `npm run test:robot`. The tests tilt every pair on a board in the simulation too, and check that it slides at the same angle.

## Follow an order

[data/orders.json](../data/orders.json) lists the 31 orders that are in the store. Each has its products, the number of its pigeonhole, and how far it has come:

| Stage | Where to see it |
|---|---|
| `picked` | Order 7462 is still in its crate on the first packing table, next to an empty bag |
| `packing` | Order 7461 is in an open bag on the second table |
| `packed` | Order 7460 is in a closed bag on the third table, with its label on |
| `waiting` | The other 28 are in their pigeonholes, and listed on the riders' screen |

Click a bag to see its order, weight and pigeonhole. Press O to look at it by itself. An order is packed in one bag, and small orders have the top of the bag folded over further. The label has the order number, a large pigeonhole number and a barcode that scans.

The crates and open bags were packed in the same physics simulation as the truck. In a bag, heavy things go in first, nothing carries more than it can, and everything stays low enough to close it. So run `npm run truck` again after changing an order that is `picked` or `packing`.

## Read a shelf label

Every shelf location has its own code, printed on its label as text, a barcode and a QR code. `L0-A1-002-03-C` means:

| Part | Meaning |
|---|---|
| `L0` | Ground floor |
| `A1-002` | Aisle A1, bay 2 |
| `03` | Third shelf from the floor |
| `C` | Right-hand third of the shelf, when facing it (`A` is the left) |

Pallets in the bulky area have the same kind of label on their front edge. `L0-B1-004-01-A` is pallet 4 there, and a pallet has only a first level. Some pallets are shared by two products, `A` on the left and `B` on the right.

Pigeonholes have a label on both sides, with a large number and a QR code. `P-044` is pigeonhole 44. They are numbered row by row from the top left, as packers see them.

## Look at a product

Click a product to see its place, size, weight, grip and price, and the ways a robot could hold it. A white outline marks it, with blue dots for a suction cup, pink dots for the two fingers of a gripper and green dots for two hands. Crates, cartons, stools, trays and signs can be clicked too. The grips are worked out from each product's shape and weight, and are starting guesses to test in simulation later.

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

Everything on the shelves comes from [data/products.json](../data/products.json), in metres and kilograms:

- `packs` describes each kind of packaging: its shape, its `surface`, its balance point, how much weight it can carry, and whether it is fragile or has to stay upright. Soft packets also have the size of their empty bag and how much it holds, and `woven` marks the plastic cloth of large sacks.
- `products` lists the products, with their size, weight, price, colours and shelf locations. `sales` is how many are sold in a day, and `holds` says what is inside a case.

To add a product without choosing its place, leave its `locations` empty and run:

```bash
npm run shelve   # gives it free places on the racks
```

Best sellers go nearest packing, heavy products go on the lower shelves, and new products of one category stay together. Products that already have a place don't move. The racks are full now, so first take a few places away from other products of the same category.

The brands are made up, and the barcodes start with 20, which is reserved for use inside a shop. Run `npm test` after editing. It checks that every product fits its shelf without overlapping anything.

## Change the store

Everything in the store comes from [data/layout.json](../data/layout.json), in metres. That includes the doors, beams, pipes, lights, cameras and shelf heights, and everything that can be moved:

- `types` gives crates, trolleys, desks and everything else that can be moved a size, weight, `surface` and balance point, and says how much they can carry. A surface is what something is made of, such as `cardboard`, and decides how well it grips other things. `hangs` marks what hangs on a wall. For crates, `stacks` says how deep their foot goes into the rim of the one below, and `handles` where the holes for hands are.
- `objects` in a zone puts them somewhere. `facing` is the side that their front is on, `turn` turns them a little more, in degrees, `holds` says which products are in a carton, `fill` names a packed crate from `data/loads.json`, `order` is the order that a bag holds or a screen shows, `load` says how a truck or trolley is loaded, `bins` names the places on a pallet, and `sign` is what a sign or waste bin says, in English and Hindi.
- `markings` and `fans` in `fittings` are the tape on the floor and the ceiling fans, and `cctv` are the security cameras.
- `racks` lists the bays with cardboard trays or blue bins, the aisles with paper signs, and the unopened cartons that wait on a shelf.

After editing it, run:

```bash
npm run floor-plan   # redraws docs/floor-plan.svg
npm test             # checks that nothing overlaps and everything can be reached
```

## If something goes wrong

| What you see | What to do |
|---|---|
| "The 3D view could not start" | Turn on hardware acceleration in the settings of your browser, and restart it |
| The picture is jerky | Choose a lower quality on the start screen, and close other pages with 3D pictures |
| "Your browser needs a moment" | Browsers hold on to the mouse for about a second after Esc. Click again |
| A change in `data/` breaks the page | Run `npm test`. It names the thing that overlaps, floats or doesn't fit |
| "localhost:4173 is already used" in the browser tests | An older test run or preview is still open. Stop it first |
| "robot/.venv/bin/python: No such file" | Run `npm run setup:robot` |
| "python3.13: command not found" | Install [Python 3.13](https://www.python.org/downloads/), and open a new terminal |

## Find your way in the code

| Folder | What is in it |
|---|---|
| `data` | Everything that describes the store: layout, products, parcels, orders, tasks and the tour |
| `src/layout` | Turns the layout into places and boxes: rooms, racks, trucks, pigeonholes and the street |
| `src/products`, `src/parcels`, `src/orders` | What is on the shelves, in the truck and in the bags, and everything that is printed |
| `src/world` | Draws all of it, and measures the light |
| `src/player` | Walking, bumping into things, finding a way, and the tour |
| `src/ui` | The address, the details and the tour's text |
| `scripts` | The simulations that pack, load and pile things, whose results are saved in `data` |
| `robot` | The truck as a live simulation in Python, and soon the robot that unloads it |
| `tests` | Unit tests, tests of the Python code, and tests in a real browser |

`src/layout`, `src/parcels` and `src/orders` don't need a browser, so later phases can use the same store in a simulator.
