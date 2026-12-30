# Darkstore 3D build plan

## Store layout

![Darkstore floor plan](floor-plan.svg)

The store is 26 m x 15 m (about 4,200 sq ft), the size of an average Instamart store. Goods move one way: truck, receiving, racks, packing, pigeonholes, rider. Riders never enter the stock area.

Positions are in metres from the top-left corner: x runs right and y runs down. The live values are in [data/layout.json](../data/layout.json), which also draws the floor plan above.

| Zone | x | y | Width | Depth |
|---|---|---|---|---|
| Returns, damaged goods, empty crates | 0 | 0 | 4.5 | 4.0 |
| Receiving and quality check | 0 | 4.0 | 4.5 | 7.0 |
| Staff and office | 0 | 11.0 | 4.5 | 4.0 |
| Bulky goods | 4.5 | 0 | 3.5 | 3.6 |
| Produce cold room | 8.0 | 0 | 5.0 | 3.6 |
| Chiller | 13.0 | 0 | 4.0 | 3.6 |
| Freezer | 17.0 | 0 | 3.5 | 3.6 |
| Robot charging (three marked bays, empty for now) | 20.5 | 0 | 5.5 | 3.6 |
| Main racks | 6.0 | 5.35 | 12.0 | 9.65 |
| Packing | 19.5 | 5.35 | 4.0 | 9.65 |
| Pigeonholes | 23.5 | 5.35 | 0.5 | 9.65 |
| Rider pickup | 24.0 | 3.6 | 2.0 | 11.4 |
| Street front | 26.2 | 2.4 | 2.8 | 13.1 |

| Object | Size | Basis |
|---|---|---|
| Rack bay | 1.2 m wide, 0.45 m deep, 2.1 m high, 6 shelves | Within rack supplier ranges |
| Racks | 4 double-sided rows and 1 wall row, 90 bays in total | Design choice |
| Aisles | 1.4 m wide | Estimate; allows a robot and a person to pass |
| Ceiling | 3.4 m, or 2.6 m in cold rooms | Estimate |
| Truck shutter | 2.1 m wide, 2.4 m high | Estimate |
| Cold room doors | 1.0 m wide | Estimate |
| Truck cargo body | 3.07 m x 1.96 m, 1.84 m high | [Tata 407 Gold, 10 ft](https://trucks.tatamotors.com/tata-sfc-407-gold) |
| Plastic crate | 0.6 m x 0.4 m x 0.3 m, and 1 cm less for each one in a stack | Common standard size. [One of this size](https://transoplast.com/product/stacking-bin-e3-red-600-x-400-x-h-300-mm/) adds 29 cm to a stack and has open handles on all four sides. |
| Pallets | 5 wooden pallets of 1.2 m x 1.0 m in the bulky area | Common size in India |
| Platform trolley | 0.91 m x 0.61 m, carries 300 kg | [Equal 300 kg trolley](https://flipkart.com/equal-300-kg-capacity-foldable-platform-trolley/p/itma3ede4fa08699) |
| Crate dolly | 0.6 m x 0.4 m, 0.16 m high | [Plastic box dolly](https://www.ajproducts.co.uk/p/plastic-box-dolly-18663-18661?VAT=1) |
| Staff lockers | 5 columns of 6, each 0.38 m x 0.45 m, 1.83 m high | [Godrej 6-door locker](https://www.tradeindia.com/products/personal-locker-unit-2966564.html) |
| Packing tables | 4 of 1.3 m x 0.8 m, 0.9 m high | Estimate |
| Paper bag | 305 x 178 mm, 432 mm high when open | [Paper grocery bag](https://www.zoro.com/partners-brand-grocery-bags-12-x-7-x-17-kraft-pk500-bgg111k/i/G5511086/) made in India |
| Pigeonholes | 90, each 376 x 500 mm and 366 mm high, in 5 rows | Made to fit the bag |
| Label printer | 232 x 288 x 156 mm | [TSC TE244](https://www.barcodevault.com/desktop-printers/TSC/tsc-te244-barcode-printer) |
| Motorcycle | 2.0 m x 0.72 m, 1.05 m high | Size of a [Hero Splendor Plus](https://www.autocarindia.com/compare-bikes/hero-motocorp-splendor-plus-vs-honda-bikes-activa-6g) |
| Scooter | 1.83 m x 0.7 m, 1.16 m high | Size of a [Honda Activa 6G](https://www.autocarindia.com/compare-bikes/hero-motocorp-splendor-plus-vs-honda-bikes-activa-6g) |
| Delivery bag | 0.41 m cube | [16-inch delivery bags](https://m.indiamart.com/impcat/delivery-bags.html) |

**Layout check:** 1,500 simulated orders averaged 41 m of walking and 80 seconds of picking. That leaves 40 to 70 seconds for packing within the 2 to 2.5 minutes real pickers report. It assumes a walking speed of 1.2 m/s and 10 seconds per product.

The facts behind these choices are in the [research and roadmap](darkstore-plan.md).

## Zooming into small tasks

The store is also a set of small problems, such as how parcels are packed in a truck and the best way to pick one up. To study these closely, **everything that moves is a real, separate object, never just decoration**.

You can zoom through every level: store, zone, truck or rack, stack or shelf, crate, single item. Any level can also open by itself as a small **task scene**, using the same data as the full store.

| Task scene | What it studies | Ready after |
|---|---|---|
| Shelf picking | Reaching one item without disturbing its neighbours | PR 8 |
| Shelf restocking | Placing new stock behind old stock | PR 8 |
| Cold room picking | Handling loose, delicate and uneven items | PR 10 |
| Truck unloading | Which parcel to take first, and how to hold it | PR 11 |
| Crate unpacking | Picking from a crate of mixed items | PR 11 |
| Bagging | Heavy items at the bottom, fragile ones on top | PR 13 |
| Pigeonhole drop-off | Fitting a soft bag into a tight slot | PR 13 |

### What every object knows about itself

| Information | Examples |
|---|---|
| Identity | Unique ID, type, barcode |
| Place | What it is inside or on top of, exact position and rotation |
| Physics | Size, weight, balance point, friction, softness |
| Handling | Which way up, how much weight it can carry, fragile or not, temperature |
| Grasp points | Handles, flat faces for suction, edges to pinch, one or two hands |

### Parcel types

Weights include the contents. How each parcel is best held is a starting guess for the simulation to test.

| Parcel | Typical contents | Size | Weight | Likely way to hold it |
|---|---|---|---|---|
| Plastic crate | Mixed groceries | 60 x 40 x 30 cm | 6 to 18 kg | By its handles |
| Cardboard carton | Snacks, packaged food | 45 x 35 x 32 cm or 36 x 28 x 24 cm | 2 to 28 kg | Suction on a flat face, or squeezed from two sides |
| Sack | Atta, rice | 51 x 37 x 11 cm or 68 x 43 x 15 cm | 10 or 25 kg | Scooped from underneath, because it sags |
| Shrink-wrapped pack | Water | 31 x 23 x 27 cm or 38 x 26 x 22 cm | 12 kg | Squeezed from two sides, because the film can tear |
| Milk crate | Milk and curd pouches | 44 x 32 x 25 cm (estimate) | 10 to 12 kg | By its handles, kept level |
| Insulated box | Frozen food | 60 x 40 x 32 cm | 9 to 11 kg | By its handles, and unloaded early |
| Odd shapes | Brooms, buckets, mops | Up to 125 cm long | 4 to 5 kg | Case by case |

### How the truck is packed

One layer holds 21 crates, so a truck carries about 105 to 126 crates in 5 or 6 layers. A mixed load is about 120 parcels. The store needs roughly 430 crates a day, or about 4 deliveries, which fits the 3 to 5 a day reported for real stores.

Each truck can be loaded in four ways, from easy to hard:

1. **Tidy:** same-size crates in straight stacks.
2. **Mixed:** crates, cartons and sacks together.
3. **Shifted:** a mixed load that moved during the drive.
4. **Badly packed:** heavy on light, leaning stacks and blocked parcels.

### How the best pick is found

1. List the parcels that can be reached.
2. Try several ways of holding each one.
3. Simulate each attempt, and record slips, falling parcels, damage and time.
4. Choose the best, remove that parcel, and repeat, because every pick changes the stack.

These results give a baseline first, then training examples for a robot. Earlier [truck unloading research](https://arxiv.org/abs/1910.09453) treats the choice of the next box in a similar step-by-step way.

## Scope

**Included:** the full store as a realistic 3D space you can walk through, with stocked shelves, all rooms, the truck bay and the rider area. The task scenes and the object data behind them are included too.

**Not included yet:** live orders, moving workers, VLMs and robots. Testing the best pick needs a robot gripper, so it comes after this build. Truck unloading can start as soon as PR 11 is merged, without waiting for the full store.

## Tools

| Tool | Used for |
|---|---|
| Three.js 0.188 | Drawing the 3D store in the browser |
| TypeScript 7 and Vite 8 | Code and local development server |
| Blender 5.3 | Vegetables and other shapes that are hard to make in code |
| MuJoCo 4.2 (its npm package) | Packing crates and trucks, and checking that parcels stack and settle realistically |
| Vitest 5 | Checking layout and object data |
| Playwright 1.66 | Taking screenshots from fixed camera positions |
| Poly Haven and ambientCG | Free CC0 surface textures such as concrete and metal |

## Steps

Each step is one pull request, and each is reviewed before the next begins.

PR 11 needs only PRs 1 to 7, so it can move earlier if parcels become the priority.

| PR | Step | Branch |
|---|---|---|
| 1 | Planning docs | `docs/3d-build-plan` |
| 2 | Project setup | `feat/project-setup` |
| 3 | Layout data and block model | `feat/layout-blocks` |
| 4 | Building and lighting | `feat/building-shell` |
| 5 | Racks and shelf labels | `feat/racks-labels` |
| 6 | Product list and hard packs | `feat/hard-products` |
| 7 | Soft packets | `feat/soft-packets` |
| 8 | First realistic aisle | `feat/first-aisle` |
| 9 | All aisles and bulky goods | `feat/all-aisles` |
| 10 | Cold rooms | `feat/cold-rooms` |
| 11 | Parcels and truck loading | `feat/parcels-truck` |
| 12 | Receiving, returns and staff room | `feat/receiving` |
| 13 | Packing, pigeonholes and rider area | `feat/packing-pickup` |
| 14 | Final walkthrough | `feat/walkthrough` |

### PR 1: Planning docs

- **What:** this plan, the floor plan, and the research behind them.
- **How:** collect published store figures and photos, draw the layout to scale, and test its walking distances.
- **Using:** Markdown and SVG.
- **Done when:** the layout and the steps are agreed.

### PR 2: Project setup

- **What:** an app that opens in the browser with a flat floor you can walk on in first person.
- **How:** set up the project, add mouse-look and WASD walking at eye height, show a frame-rate counter, and run type checks and tests on every pull request.
- **Using:** Vite, TypeScript, Three.js `PointerLockControls`, Vitest, Playwright, GitHub Actions.
- **Done when:** one command starts the app, and all checks pass.

### PR 3: Layout data and block model

- **What:** the whole store at correct scale, built from plain coloured blocks.
- **How:** put every zone, wall, door and rack in one data file, then generate the 3D blocks and the floor plan image from it. Store objects in levels, so a crate belongs to a truck and an item belongs to a crate. Let any zone open by itself, and add collisions so you can't walk through walls.
- **Using:** `data/layout.json`, TypeScript, Three.js, Vitest.
- **Done when:** you can walk from the truck door to the rider door, any zone opens by itself, and tests confirm that nothing overlaps and every zone is reachable.

### PR 4: Building and lighting

- **What:** a real-looking empty building with a worn concrete floor, painted walls, ceiling beams, pipes, tube lights, CCTV cameras, shutters and doors.
- **How:** replace the blocks with detailed walls and surfaces, light the store from its tube lights, and add soft contact shadows.
- **Using:** Three.js `WebGPURenderer` with physically based materials, `LightProbeGrid` (light measured at points around each room), ambient occlusion for the contact shadows, and CC0 textures.
- **Done when:** the empty store looks believable from six fixed cameras.

### PR 5: Racks and shelf labels

- **What:** blue slotted-angle racks with metal shelves, yellow panels, and a barcode label for every shelf location.
- **How:** build one detailed bay with punched holes and bolts, then repeat it for all 90. Let the racks shade the aisles, which the plain blocks don't. Generate location codes in the real format, such as `L0-A1-002-03-C`, and print each one as text, a barcode and a QR code.
- **Using:** Three.js instancing (one model drawn many times cheaply), `qrcode` and `jsbarcode`.
- **Done when:** every location has a unique code, the QR codes scan from a screenshot, and the racks match the reference photo.

### PR 6: Product list and hard packs

- **What:** a list of about 60 products, plus 3D models for the boxes, bottles, cans, jars and tubs.
- **How:** record each product's size, storage zone, shelf location, physics, handling rules and grasp points. Design labels for made-up Indian-style brands, and stack products on shelves with small random gaps and rotations.
- **Using:** `data/products.json`, Three.js, canvas-drawn labels, Vitest.
- **Done when:** every product fits its shelf without overlapping, and the same random seed always gives the same store. Clicking any product shows its data.

### PR 7: Soft packets

- **What:** realistic bags of atta, rice, dal, chips and masala. These matter most for realism, because they fill most of the shelves in the real photos.
- **How:** inflate and crumple flat packets with a cloth simulation, make several variations of each, let them settle into messy piles, and export lightweight models.
- **Using:** our own cloth simulation in TypeScript, glTF models, `gltf-transform` for compression. Blender was tried first, but its cloth ballooned or flew apart when packets were stacked. Our own keeps the contents of each packet exactly, and gives the same piles every time.
- **Done when:** piles look slumped and uneven, with no two neighbouring packets identical.

### PR 8: First realistic aisle

- **What:** aisle A1 finished to final quality, setting the standard for the rest of the store.
- **How:** add cardboard trays, stacked cartons, plastic stools, blue crates, paper signs, half-empty shelves and dust. Let the steel shelves and shiny film reflect the aisle around them. Place a camera at the same angle as the real Blinkit aisle photo, compare the two, and fix the differences.
- **Using:** everything so far, plus one picture of the aisle in every direction for the reflections, and Playwright screenshots.
- **Done when:** the side-by-side comparison is approved, and one rack bay opens as the shelf picking and restocking scenes. PRs 9 to 14 wait for this, unless PR 11 is moved earlier.

### PR 9: All aisles and bulky goods

- **What:** all four aisles stocked, plus the bulky area with large sacks and water cases.
- **How:** fill racks from the product list, with fast sellers nearest packing. A script gives new products their places, with one aisle for each category and heavy products on the lower shelves. Use simpler models for distant items and skip anything out of view or hidden behind racks. Draw all products of one shape together, whatever is printed on them.
- **Using:** Three.js instancing, level of detail and texture arrays (many prints in one texture), and our own packet simulation for the large sacks.
- **Done when:** the store runs at 60 frames per second at 1080p on the development Mac.

### PR 10: Cold rooms

- **What:** the produce room, chiller and freezer.
- **How:** build insulated panels, heavy doors and strip curtains. Add loose vegetables, paper name signs, blue bins, a weighing scale, milk pouches, ice cream tubs, large fans, frost and light fog.
- **Using:** Blender for vegetables, Three.js fog and frost materials.
- **Done when:** the produce room and freezer hold up next to their real photos, and the produce room opens as a task scene.

### PR 11: Parcels and truck loading

- **What:** all seven parcel types, and a truck that can be loaded in the four ways described above.
- **How:** build each parcel as its own object, with crates and cartons that open to show separate items. Write a loader that fills the truck from a chosen pattern and random seed. Export the truck scene to MuJoCo and let the load settle under gravity.
- **Using:** Three.js, MuJoCo from npm, `data/parcels.json`. MuJoCo runs in Node, so neither Python nor Blender is needed. Sacks and packets are stiff in the simulation, in the shape they settled into before.
- **Done when:** the truck and crate scenes open by themselves, any parcel can be selected to see its data and grasp points, and tidy loads stay standing in MuJoCo.

### PR 12: Receiving, returns and staff room

- **What:** the areas where parcels arrive, get checked and are sorted.
- **How:** add platform trolleys, crate dollies, a pallet truck, a checking table with a laptop and scanner, crates of damaged and expired goods inside a red line, waste bins, lockers and an office desk. Load the trolleys in the same physics simulation as the truck, and push them around. Signs are in English and Hindi.
- **Using:** Three.js and MuJoCo. The shapes turned out simple enough to make in code, so Blender is not needed.
- **Done when:** every parcel type fits through the shutter and onto a trolley at real scale.

### PR 13: Packing, pigeonholes and rider area

- **What:** the final part of an order's journey, from packing table to street.
- **How:** build four packing stations with bags, screens and label printers. Add a numbered pigeonhole rack open on both sides, a rider counter, and a street front with parked two-wheelers. A list of orders says what is in every bag, on every screen and in every pigeonhole. Pack the crates and open bags in the same physics simulation as the truck.
- **Using:** Three.js, MuJoCo, `data/orders.json`. The two-wheelers are made in code too, from smooth cross-sections, so Blender is not needed.
- **Done when:** a packed bag fits every pigeonhole, can be reached from both sides, and the bagging and pigeonhole scenes open by themselves.

### PR 14: Final walkthrough

- **What:** the finished store, polished and ready for the working-store phase.
- **How:** fix visual gaps: paint the outer walls, close the roof edge, and put a lane with houses behind the truck yard. Even out the light between rooms, and remove lines on the floor where reflections or measured light ended suddenly. Make the store's eight security cameras usable as views. Add a guided tour that finds its own way from the truck to the riders, a quality menu, and a [guide](guide.md).
- **Using:** Three.js, Playwright.
- **Done when:** a full walk from truck to rider has no visible errors and stays at 60 frames per second, and all seven task scenes open correctly.

## Risks

| Risk | Plan |
|---|---|
| Soft packets look fake | Handle them early, in PR 7, before stocking the whole store |
| Thousands of products slow the store down | Measure the frame rate in every PR from PR 5 |
| Full physics on every object is too slow | Run physics only inside the open task scene |
| Real dimensions are unknown | Keep sizes in one data file so they are easy to correct |
| Photo and brand rights | Link to reference photos without storing them here, and use made-up brands |
