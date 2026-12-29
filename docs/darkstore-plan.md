# Darkstore research and roadmap

Researched 24 December 2026. Goal: a realistic Indian quick-commerce darkstore, run by people first and robots later, as a way to learn VLMs, VLAs and robot training.

Confidence labels: **Official** = company filing. **Seen** = visible in photos or reported from a store visit. **Reported** = trade, vendor or job site. **Assumed** = a design choice that can change.

## 1. What a real darkstore looks like

| Fact | Value | Confidence |
|---|---|---|
| Average Instamart store | about 4,200 sq ft (5.21M sq ft across 1,240 stores) | Official [1] |
| Orders per store per day | 1,192 on average | Official [1] |
| Average order value | ₹708, before discounts | Official [1] |
| Orders at a Blinkit store in Ranchi | 500 to 700 a day, over 1,000 at festivals | Seen [2] |
| Peak hours | 6 to 11 AM and 5 to 11 PM | Seen [2] |
| Time from picking to handover | about 2 minutes | Seen [2] |
| Picker's own estimate | 2 to 2.5 minutes per order | Reported [3] |
| Items per order | 4.7 different products, 2.3 units of each | Reported [4] |
| Restocking | every morning plus top-ups [2]; 3 to 5 small deliveries a day [4] | Seen / Reported |
| Racks | 1.8 to 2.4 m high, 0.3 to 0.6 m deep, 0.9 to 1.5 m wide | Reported [5] |
| Aisles | 0.8 to 1.0 m according to one rack supplier | Reported [5] |
| Cold storage | chilled at 5°C or below, frozen at -18°C or below | Reported [6] |

Sources disagree widely on products per store (2,000 to 20,000). The ITLN article gives its store as 3,000 square metres, which is probably meant to be square feet.

### Details from the store photos

The [ITLN visit](https://www.itln.in/logistics/how-everything-delivered-in-minutes-works-1354155) has five photos from inside a Blinkit store:

- Blue slotted-angle rack posts, bare metal shelves and yellow side and back panels.
- A barcode and QR label on the shelf edge for every location, in the form `L0-A1-002-03-C`. This probably means level, aisle, rack, shelf, bin.
- Soft bags of rice, dal and snacks lying in loose piles, with cardboard dividers between products.
- Cartons stacked on the aisle floor, plastic stools for reaching high shelves, and CCTV cameras overhead.
- A walk-in produce room with loose vegetables, paper name labels, blue plastic bins and a weighing scale.
- A walk-in freezer with large fans, frost on the shelves and slightly foggy air.
- A handheld scanner showing the location, product photo, quantity and a running timer.

### The back rooms

No public photos of the receiving, returns or staff areas of a darkstore were found. The rooms in the 3D store are based on listings of the equipment, on what is normal in Indian workplaces, and on what food inspectors looked for:

- Inspectors in [Pune](https://www.businesstoday.in/india/story/maharashtra-fda-suspends-amazon-bigbasket-dark-store-licences-in-pune-over-food-safety-violations-568913-2026-11-21), [Mumbai](https://inc42.com/buzz/fda-suspends-zeptos-dharavi-warehouse-licence-for-food-safety-violations/) and [Hyderabad](https://thesouthfirst.com/telangana/hyderabad-expired-food-cockroaches-found-at-instamart-zepto-and-flipkart-dark-stores-tg-safe-suspends-licences/) reported problems such as food stored directly on the floor and expired products that were not kept apart from the rest.
- A distributors' association asked for [separate marked areas](https://www.freepressjournal.in/tech/aicpdf-demands-uniform-food-safety-norms-for-blinkit-zepto-instamart-dark-stores-amid-rising-hygiene-concerns) for damaged and expired products.

So in the 3D store, all goods in the back rooms stand on pallets, dollies, trolleys or tables, and rejected goods are kept inside a red line.

### Packing and rider pickup

- At a [Zepto store](https://www.businesstoday.in/magazine/deep-dive/story/how-dark-stores-are-powering-growth-of-quick-commerce-players-374569-2023-03-23), a screen at the packing table shows what is in the order. It is packed in a paper bag, and put in a pigeonhole near the entrance for the rider.
- Riders wait [outside the store](https://www.businesstoday.in/magazine/deep-dive/story/quick-commerce-firms-go-big-on-dark-stores-517751-2026-02-24), and their two-wheelers [crowd the street](https://www.deccanherald.com/india/karnataka/bengaluru/express-delivery-problem-crowding-near-dark-stores-1106787.html) in front of it.
- An Instamart supplier describes [pickup by scanning](https://pidge.in/case-study/instamart).

No photos of a packing table or a pigeonhole rack in a darkstore were found. Their size and number, the riders' counter and screen, the bench and the drinking water are therefore assumed. The street, its shops and the store's own name, Judwa Mart, are made up.

No confirmed walkthrough video was found, only explainers and [a podcast with darkstore operators](https://www.youtube.com/watch?v=RP-0Ri9Dk8M).

## 2. Store layout

The floor plan, zone sizes and layout check are in the [3D build plan](3d-build-plan.md).

## 3. What happens inside

1. **Receive:** a truck arrives from the mother hub (the city warehouse). Staff unload crates, scan them, and check quantity, damage and expiry.
2. **Put away:** items go to their labelled bins, with newer stock behind older stock.
3. **Pick:** a new order goes to a free picker, whose scanner shows each location. They scan every item.
4. **Pack:** items are checked and bagged, with cold items kept separate.
5. **Hand over:** the bag goes into a numbered pigeonhole, and the rider collects it.
6. **Keep in order:** restock low bins, remove expired items, count stock and handle returns.

**Workload estimate:** about 12,900 units leave the store each day (1,192 x 4.7 x 2.3), so roughly 430 crates come in at 30 units per crate. If the busiest hour has 130 orders, the store needs about 6 pickers. The crate size and busiest-hour figures are assumed.

**Problems to simulate:** wrong bin, wrong count, damaged or expired item, blocked aisle, late truck, order surge, no riders, cold-room failure.

## 4. Where robots and AI fit

| Job | Main technique | Difficulty |
|---|---|---|
| Check shelves: empty, misplaced, blocked | VLM | Low |
| Decide what to do next | Rules first, then VLM or RL | Medium |
| Carry crates and orders around | Standard navigation; RL for many robots | Medium |
| Unload crates from the truck | Motion planning, then RL | Medium |
| Bag orders and place them in pigeonholes | Imitation learning or VLA | High |
| Pick from and restock shelves | VLA | Very high |

**What to expect from VLAs.** [RoboBenchMart](https://arxiv.org/html/2511.10276v2), an open darkstore robot benchmark, tested four models. The best one, pi0.5, put an item in a basket 55% of the time in familiar scenes, 31% in new scenes and 5% with new items as well. Every model scored 0% on multi-step jobs. It also leaves out soft packets, which are common in Indian stores.

## 5. Roadmap

| Phase | What gets built | Done when |
|---|---|---|
| 1 | The full 3D store, following the [3D build plan](3d-build-plan.md) | You can walk through every zone |
| 2 | A robot that unloads the truck, following the [robot plan](robot-plan.md) | Its speed, drops and damage are measured, first with a planner and then with AI |
| 3 | Orders, stock, workers, trucks and riders | Timings match section 1 |
| 4 | Playable picker mode and shelf cameras | Images are saved with automatic labels |
| 5 | VLM shelf checker | Tested on real photos as well as game images |
| 6 | Robots that carry crates and orders | They are compared with the human-run store |
| 7 | Robot arms that pick and restock, starting with one boxed product | Success rate is measured on new items and positions |

Phase 1 is finished. Phase 2 brings the first robot forward, because the truck is a small job that can be studied by itself.

Robots first copy demonstrations made by a motion planner or by a person controlling the robot, then improve through reinforcement learning. Simulated workers provide the baseline to beat and realistic traffic.

**Scores for every phase:** order time, orders per hour, wrong items, out-of-stocks, damage, and cost per order.

**Hardware:** phases 1 to 6 should be manageable on a Mac with an M5 Pro and 24 GB of memory. ManiSkill, which RoboBenchMart uses, supports macOS [on the CPU only](https://maniskill.readthedocs.io/en/latest/user_guide/getting_started/macos_install.html), so a rented NVIDIA GPU may help with VLA training in phase 7. Phase 2 is planned to work without one: a small VLA can be trained on the Mac, and the steps that need a GPU are [optional](robot-plan.md#only-if-a-gpu-is-rented).

## Sources

1. [Swiggy Q2 FY27 shareholder letter](https://www.swiggy.com/corporate/wp-content/uploads/2026/10/Q2-FY2027-Shareholder-letter.pdf), page 7
2. [ITLN visit to a Blinkit store in Ranchi](https://www.itln.in/logistics/how-everything-delivered-in-minutes-works-1354155), January 2025
3. [Swiggy Diaries picker profiles](https://blog.swiggy.com/tag/instamart/), from a search excerpt
4. [Stackbox darkstore guide](https://www.stackbox.xyz/blogs/q-commerce-warehouse-ops-india-dark-store-management-guide), vendor's own benchmarks for a store of about 3,000 sq ft
5. [Vaishno darkstore racks](https://www.vaishnorack.com/industries/dark-store-quick-commerce-racks), from a search excerpt because the page did not load
6. [Pexeta darkstore automation paper](https://www.pexeta.in/whitepapers/dark-store-automation-cold-chain-quick-commerce-india-2026), citing FSSAI, the food regulator
