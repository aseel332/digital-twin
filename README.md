# Darkstore

A realistic 3D Indian quick-commerce darkstore, built for learning VLMs, VLAs and robot training.

| | | |
|---|---|---|
| ![A truck in the yard behind the store](docs/images/yard.jpg) | ![Loaded trolleys in the receiving area](docs/images/receiving.jpg) | ![An aisle between full racks](docs/images/aisle.jpg) |
| ![Vegetables in blue bins in the cold room](docs/images/produce.jpg) | ![Packing tables next to the pigeonholes](docs/images/packing.jpg) | ![Motorcycles and scooters outside the riders' door](docs/images/street.jpg) |

You can walk through a 26 m x 15 m store in first person, or be shown around by a guided tour. Everything in it is a separate object with a real size and weight:

- **500 made-up Indian products**, from boxes and bottles to slumped piles of dal, atta and chips, on 109 rack bays with a scannable label for each of the 1,899 shelf locations.
- **Three cold rooms** with loose vegetables in blue bins, milk pouches, and frosty shelves of ice cream and frozen food.
- **A truck at the shutter** with about 120 parcels in it, and behind it the rooms where they are checked, sorted and put on trolleys.
- **31 orders** on their way through four packing tables and 90 numbered pigeonholes, which packers fill from one side and riders empty from the other.
- **Seven practice scenes** with one job in each, such as picking from a shelf or unloading the truck. They are the first training grounds for the robots.

The building is finished. Next comes a robot that unloads the truck, and after that a working store with people, trucks and riders. The [research and roadmap](docs/darkstore-plan.md) explains why, the [3D build plan](docs/3d-build-plan.md) how the store was built, and the [robot plan](docs/robot-plan.md) what happens next.

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer. The picture is best on a computer with a graphics card.

```bash
npm install
npm run dev
```

Your browser opens the store. Click the page to start walking with W A S D and the mouse, or take the guided tour.

## What to do next

The [guide](docs/guide.md) explains everything that you can do:

| I want to | Go to |
|---|---|
| See the whole store without walking | [Take the tour](docs/guide.md#take-the-tour) |
| Open one room, rack or parcel by itself | [Zoom into one part](docs/guide.md#zoom-into-one-part) |
| Open a small job for a robot | [Practise one job](docs/guide.md#practise-one-job) |
| Use the same view every time, or the store's security cameras | [Look through fixed cameras](docs/guide.md#look-through-fixed-cameras) |
| Make it run faster | [Choose the quality](docs/guide.md#choose-the-quality) |
| Study how a truck is loaded, or use the load in MuJoCo | [Look at parcels in a truck](docs/guide.md#look-at-parcels-in-a-truck) |
| Pull parcels out of a truck, with live physics | [Pull parcels around](docs/guide.md#pull-parcels-around) |
| Move a rack, add a product or change a room | [Change the store](docs/guide.md#change-the-store) |
| Fix a problem | [If something goes wrong](docs/guide.md#if-something-goes-wrong) |

## Check it

```bash
npx playwright install --no-shell chromium   # first time only
npm run setup:robot                          # first time only, needs Python 3.13
npm run check
```

This runs the type check, the unit tests, the tests of the robot's Python code and the browser tests. GitHub runs the same checks on every pull request.

Surface textures are free CC0 files. Their sources are in [public/textures/CREDITS.md](public/textures/CREDITS.md). Product labels use the [Baloo 2](https://github.com/EkType/Baloo2) font, and the names on the blue bins use [Kalam](https://github.com/itfoundry/kalam), both under the SIL Open Font License 1.1.
