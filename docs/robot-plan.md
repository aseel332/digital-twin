# Truck unloading robot plan

Written 29 December 2026. Goal: a robot that unloads the truck, as close to real life as we can get, and designed so that one like it could be built.

It first works with ordinary code, which gives a score to beat. Then it is trained with AI, and the two are compared. All of this runs on the Mac. A rented GPU is an extra that may or may not come, and no step waits for it.

![The robot in the truck, from the side and from above](robot-side-view.svg)

## Choices

Agreed on 29 December 2026:

| Choice | Agreed |
|---|---|
| Arm | The UR20 |
| Base and gripper | Our own, designed in real CAD software and within the limits of real parts |
| Where it is built | In Python with MuJoCo on the Mac, using tools that robot makers use too |
| The 3D store | Plays back finished runs. The physics doesn't run live in the browser. |
| Getting into the truck | A lift platform in a shallow pit. The truck floor is 0.9 m above the store floor, and a lift table for this weight is still about 0.4 m high when folded, so it needs a pit to lie level with the floor. A fixed raised dock would block the shutter. |
| Where parcels go | Onto trolleys on both sides of the platform, which the store already uses. A conveyor comes back into play if driving back and forth turns out to take most of the time. |
| 3D shapes of the UR20 | The real ones, together with their licence. They may be shared as part of a download that includes it. Use has to stay non-commercial, and pictures need a copyright line. |
| Rented GPU | Not decided. [Its steps](#only-if-a-gpu-is-rented) are only done if one is rented. |

## The robot

| Part | Plan | Basis |
|---|---|---|
| Arm | [UR20](https://www.universal-robots.com/manuals/latest/en/datasheets/ur20/): 6 joints, 1.75 m reach, lifts 20 kg, weighs 64 kg | Real product |
| Control box | 12 kg, inside the base | Real product |
| Base | 1.2 x 0.8 m, 0.35 m high, about 300 kg with its batteries. Its wheels also drive sideways. Lighter bases that can be bought, like the Ridgeback and MiR250, can tip over with an 18 kg crate held out to the side. | Our design |
| Gripper | Suction for closed boxes, and a clamp or hook for open crates. About 3 kg and 15 cm long. | Our design around real parts. The weight is a guess. |
| Cameras | One on the wrist and one on a post on the base. Both also measure distance. | Real product, such as the RealSense D435i |

- **Weight:** the robot and the heaviest parcel come to about 410 kg, so the lift platform has to carry at least 500 kg.
- **Mounting:** the arm stands 25 cm in front of the middle of the base, to reach further into the stack.
- **Similar robots:** [CARGO](https://www.researchgate.net/publication/400638105_CARGO_A_Mobile_Manipulator_Solution_for_Container_Unloading) (research, from a search excerpt) unloads containers with a UR20 on its own wheeled base. [Pixmo](https://spectrum.ieee.org/anywhere-robotics-pixmo) is sold with a FANUC arm on a base the size of a pallet. [Stretch](https://bostondynamics.com/wp-content/uploads/2026/03/Stretch-Brochure-2026-Final-1.pdf) by Boston Dynamics lifts 23 kg and unloads 600 to 800 cases an hour.

A design from simulation is believable, not ready to build. A real one would still need an engineer to check its strength, wiring and safety, and then a prototype.

## How it works

For each parcel, the robot repeats six steps:

1. **Look:** find the parcels with its cameras.
2. **Choose:** pick one that can come out without others falling.
3. **Grip:** use suction or the clamp.
4. **Move:** follow a path that hits nothing.
5. **Place:** put it on a trolley.
6. **Check:** see whether anything slipped or fell.

Until training starts, "look" uses the exact positions from the simulation. This keeps mistakes in seeing apart from mistakes in handling.

| Where | What runs there |
|---|---|
| Python on the Mac | The live truck and robot in MuJoCo's own window, the planner, the scores and the training |
| Node on the Mac | The scripts that load the truck. They also write the truck as a MuJoCo file for Python, so that there is only one truck. |
| The 3D store in the browser | Playing back runs, from any side |
| Linux container on the Mac | ROS 2, MoveIt 2 and URSim, only for checking |
| Rented GPU | Only if one is rented: Isaac Lab and larger models |

## Staying close to reality

What matters most comes first. The first three need no GPU.

1. **Real measurements** of weight and grip (PR 18). Published ones are in [data/measurements.json](../data/measurements.json), and [our own](guide.md#weigh-and-tilt-real-parcels) can replace them at any time. They matter more than the choice of simulator: in [one 2026 study](https://arxiv.org/abs/2603.06218), tuning MuJoCo with real data cut its error by about a third.
2. **Real limits** for the motors, suction and gripper, from datasheets (PRs 21 and 24).
3. **Variety:** weights, grip and light change a little in every training run, so that small errors matter less (PR 30).
4. **Sacks that sag** and **realistic pictures.** The Mac can do a simple version of both, and a GPU a better one.

Without a real robot, we can't prove how close we got.

## Measured before planning

All of this was measured on an M5 Pro with throwaway scripts, using MuJoCo 4.2. The steps below repeat the important ones as tests.

| Question | Result |
|---|---|
| Is the physics right? | Falling, sliding and tipping match the formulas. Diagonal grip was 0.28 instead of 0.40, and things crept 15 mm in 10 s. PR 16 fixed both. |
| Can it run live? | The whole truck runs at 0.6 to 0.8 times real speed. With only the parcels within 1.2 m of the door free, and a simple arm moving next to them, it runs at 7 times. |
| What does it have to lift? | A mixed load has about 120 parcels. Half weigh over 12 kg, and the heaviest is 28 kg. 47% are open crates, 37% closed boxes, cases or bundles, and 16% sacks. |
| How much can the UR20 lift? | 80% of a mixed load, with a 3 kg gripper. The rest has to be slid. |
| Can it reach the stack? | A 12 kg parcel at 97 to 100% of 30 places across the truck, and an 18 kg crate at 80 to 90%. The rest are mostly straight ahead, where a heavy crate brings the wrist motor near its limit. |
| Can it find a path? | Yes. It found 60 of 60 paths from the stack to its carrying position, each in less than a second, and none touched anything. |
| Can it leave with a crate? | Yes. It fits under the shutter if it holds the crate low and at least half a metre in front of the arm. |
| Can it fill a trolley? | Yes, if there is a gap of about 0.4 m between trolley and platform. Closer than that, the arm hits the edge of the platform. The heaviest crates have to be put down at a slight angle, to spare the wrist. |
| Does it tip? | Our base has at least 3 times what it needs to stay upright, with an 18 kg crate 1.3 m away and gentle braking. This is a calculation, not a simulation. |
| Can it practise on the Mac? | Yes, without pictures. On 10 cores, an hour gives about 280 hours of practice with 8 free parcels, or 49 with 29. |
| Can the Mac train a VLA? | Yes, a small one. SmolVLA learns from about 16 examples a second, using 7 GB of memory. The [run its makers suggest](https://huggingface.co/docs/lerobot/smolvla), 20,000 steps of 64 examples, would take about 22 hours. |
| Can the Mac bend a sack? | One at a time. A single soft sack hangs over an edge as it should, at 1 to 8 times real speed. A mixed load has about 18. |

The reach, path and shutter tests included the truck, the base and the arm itself, but not the neighbouring parcels. Only the path test checked whole movements. The training speed was measured with made-up pictures, and leaves out the time to load real ones. The speeds of the live truck and of practice were measured before PRs 16 to 18. Since then, a mixed or shifted truck runs at 0.2 to 0.7 times real speed, and at 3 to 4 times with only the parcels within 1.2 m of the door free, without an arm.

## Tools

| Tool | Used for | Licence |
|---|---|---|
| [MuJoCo](https://mujoco.org) 4.2 | Physics, in Python and Node | Apache 2.0 |
| [UR description](https://github.com/UniversalRobots/Universal_Robots_ROS2_Description) | Size, weight and motor limits of the UR20 | BSD, with [separate terms](https://www.universal-robots.com/legal/terms-and-conditions/terms_and_conditions_for_use_of_graphical_documentation.txt) for its 3D shapes |
| [build123d](https://github.com/gumyr/build123d) | Designing our own parts in Python, saved as STEP files that workshops can use | Apache 2.0 |
| [Onshape](https://www.onshape.com) | Looking at the parts and changing them by hand (optional) | Free for public designs |
| [mink](https://github.com/kevinzakka/mink) | Working out the arm's angles | Apache 2.0 |
| [OMPL](https://ompl.kavrakilab.org) | Finding paths that hit nothing. MoveIt 2 uses it too. | BSD |
| [ROS 2](https://docs.ros.org) and [MoveIt 2](https://github.com/moveit/moveit2) | Checking the robot and its paths with software that real robots use | BSD for MoveIt 2 |
| [URSim](https://www.universal-robots.com/download/ursim-desktop/ursim-desktop/) | Running the movements on the simulated controller of the real arm | Free from Universal Robots |
| [LeRobot](https://github.com/huggingface/lerobot) | Storing the recorded runs, and training | Apache 2.0 |
| [Isaac Lab](https://github.com/isaac-sim/IsaacLab) | Many trucks at once and realistic pictures, only if a GPU is rented | BSD |

MuJoCo, build123d, mink, OMPL and LeRobot were tried on this Mac. ROS 2 and URSim have not been tried here yet. Neither has Isaac Lab, which is made for NVIDIA cards.

## Steps

Each step is one pull request, and each is reviewed before the next begins. The store keeps working after every one.

| PR | Step | Branch |
|---|---|---|
| 15 | Planning doc | `docs/robot-plan` |
| | **Get the physics right** | |
| 16 | Grip that matches real life | `fix/parcel-grip` |
| 17 | Crates that can be held | `feat/crate-handles` |
| 18 | Real measurements | `feat/real-measurements` |
| 19 | The truck in Python | `feat/python-truck` |
| 20 | Lift platform and trolleys | `feat/truck-lift` |
| | **Build the robot** | |
| 21 | Robot design | `feat/robot-design` |
| 22 | Driving the robot | `feat/robot-model` |
| 23 | Moving the arm | `feat/arm-control` |
| 24 | Grippers | `feat/grippers` |
| 25 | One parcel | `feat/one-parcel` |
| 26 | Playing runs in the store | `feat/run-playback` |
| 27 | Check with real robot software | `feat/real-arm-check` |
| 28 | Choosing the next parcel | `feat/next-parcel` |
| 29 | Whole truck and its score | `feat/unloading-score` |
| | **Train it on the Mac** (an outline, planned again after PR 29) | |
| 30 | Recorded runs | `feat/training-runs` |
| 31 | A model that reads the stack | `feat/stack-reader` |
| 32 | Learning by copying | `feat/learn-by-copying` |
| 33 | Learning by practice | `feat/learn-by-practice` |
| 34 | A small VLA | `feat/small-vla` |
| 35 | Final comparison | `docs/unloading-results` |

Steps G1 to G5 are [only for a rented GPU](#only-if-a-gpu-is-rented). The plan is complete without them.

**Code reviews:** PR 16 includes the review of PRs 13 and 14, which is still due. The next ones are in PRs 19, 22, 25, 28, 31 and 34.

### PR 15: Planning doc

- **What:** this plan, and the working rules in [AGENTS.md](../AGENTS.md).
- **How:** measure the riskiest parts first, then split the work into small steps.
- **Using:** Markdown, SVG, MuJoCo and Python.
- **Done when:** the open choices and the steps are agreed.

### PR 16: Grip that matches real life

- **What:** parcels that slip and stay put as they should.
- **How:** change MuJoCo's contact setting, then load every truck and trolley and pack every crate again. Only save a load once everything in it rests. Compare falling, sliding, tipping and creeping with their formulas in tests.
- **Using:** `cone="elliptic"` and `impratio="100"` in `scripts/truck/physics.ts`, and `npm run truck`.
- **Done when:** grip is within 5% of its set value in every direction, nothing creeps more than 1 mm in 10 s, and all saved loads stay at rest.
- **Found on the way:** the planned `impratio="10"` was enough for a single box, but in a full truck some parcels still slid by 3 to 5 mm every second. That would be metres by the time a robot has emptied it.

### PR 17: Crates that can be held

- **What:** crates with real handle openings, and rims that lock into the crate above.
- **How:** give the physics crates the same openings that are already drawn, and replace the high friction that imitates the rims with real ones. The sizes are in `data/layout.json`, and both the drawing and the physics use them. Then load everything again.
- **Using:** MuJoCo, `scripts/truck/shapes.ts`, and the size of [a real crate](https://transoplast.com/product/stacking-bin-e3-red-600-x-400-x-h-300-mm/) that sinks 1 cm into the one below.
- **Done when:** a stacked crate can't be pulled off sideways without lifting it first, a hook holds it by its handle, and tidy loads still stay standing.
- **Found on the way:** the new crates are quicker to simulate, because a full one touches its neighbours as a single block. A tidy truck runs about twice as fast. Without the made-up friction, only about one in five badly packed loads comes to rest, so the script tries several at the same time.

### PR 18: Real measurements

- **What:** the weight and grip of real parcels, each marked as measured, published or an estimate.
- **How:** weigh cartons, a filled crate and a sack. Put each one on a board and lift one end until it slides. The grip is the height of the raised end divided by the length along the floor. Where nothing can be measured, use published values. Load everything again with the new numbers.
- **Using:** a scale, a board and a tape measure, `data/measurements.json`, `data/products.json` and `data/layout.json`.
- **Done when:** the simulation slides at the same angle as each real test, and every grip value used in the truck says where it comes from. If nothing gets measured, this step still finishes with published values.
- **Found on the way:** nothing has been measured at home yet, so all values are published or estimates. Grip belongs to a pair of materials: cardboard grips cardboard at 0.5, but a plastic crate at only 0.34. The simulation had one number for each parcel and used the larger of the two. MuJoCo can't store pairs, so parcels other than crates have a second, invisible copy that only touches some materials.

### PR 19: The truck in Python

- **What:** the truck in a window on the Mac, with live physics, where you can pull parcels around with the mouse.
- **How:** let the loading script write the truck as a MuJoCo file, and open that in Python. Parcels near the door are free, and the rest stay fixed until the ones in front are gone. Let MuJoCo skip what lies still (its sleep setting), which made one shifted load over 50 times quicker in a first try. Add the Python tests to `npm run check` and to GitHub, and the Python rules to `AGENTS.md`.
- **Using:** Python 3.13, MuJoCo and its viewer, pytest, a new `robot` folder.
- **Done when:** it keeps up with real time, a load at rest stays at rest, the same start gives the same result, and Python and Node agree on where parcels come to rest.
- **Found on the way:** sleep is not enough by itself. In a full truck, one parcel always trembles a little, and keeps all the others awake. So the parcels at the back do have to be fixed. They are let go in slices of 60 cm, as soon as something that they could be touching has moved, because otherwise some would hang in the air. In three loads, exactly the same parcels moved as when all of them are free. With steps of 4 ms, the truck runs at 3 times real speed or faster while someone pulls out a parcel at the door. It never fell below real time, not even when 13 to 31 parcels were pulled out of a truck one after the other. The robot may need steps of 2 ms, with which it still runs at twice real speed or faster.

### PR 20: Lift platform and trolleys

- **What:** a platform that rises from a pit in front of the shutter, a plate over the gap to the truck, and a place for a trolley on each side.
- **How:** add it to the layout, move the two-step ladder that stands there now, and let it carry weight in the physics.
- **Using:** `data/layout.json`, Three.js, MuJoCo.
- **Done when:** a 410 kg block rides up and rolls into the truck, people can still walk through the receiving area, and the platform opens as a scene of its own.

### PR 21: Robot design

- **What:** the base, the gripper and the mounting as real parts, and a parts list with the size, weight and limits of everything, bought or made.
- **How:** design each part in code, save it as a STEP file, and work out its weight from its material. Write the robot as one MuJoCo file, together with the UR20 and its licence.
- **Using:** build123d, the UR description, `data/robot.json`. Onshape if you want to change a part by hand.
- **Done when:** tests show that the robot fits through the shutter and into the truck, doesn't tip in its worst position, and is within the limits of every motor and of the platform.

### PR 22: Driving the robot

- **What:** the robot stands on its wheels in the simulation and drives with the keyboard. It also opens alone, with a slider for every joint.
- **How:** give its motors the strength and speed of the real ones, and its wheels real grip on the floor.
- **Using:** MuJoCo and its viewer.
- **Done when:** it drives onto the platform, rides up and enters the truck without touching anything, and brakes with a crate held out to the side without tipping.

### PR 23: Moving the arm

- **What:** give the gripper a place to go to, and the arm follows.
- **How:** work out the joint angles for a place (inverse kinematics), choose the ones that stay furthest from the motors' limits, and stop before a crash.
- **Using:** mink, MuJoCo's collision test.
- **Done when:** the gripper stops within 5 mm of any place that can be reached, and never moves faster or pulls harder than the real arm.

### PR 24: Grippers

- **What:** suction and a clamp or hook, and a small scene that tests how well each parcel type is held.
- **How:** give suction the strength from a real datasheet, and hooks a rubber coat, because a crate slides about on smooth steel. Hold, lift, shake and brake with every type, in several places. For example, the [OnRobot VGP20](https://onrobot.com/en/products/vgp20) holds 10 kg of normal cardboard, and 20 kg only when moving gently.
- **Using:** MuJoCo, many tests side by side on all cores.
- **Done when:** a table shows the best way to hold each parcel type, how often it slips, and which ones have to be slid.

### PR 25: One parcel

- **What:** the robot moves one closed carton from the truck to a trolley by itself.
- **How:** search for a path that hits nothing, neighbouring parcels included, follow it, and drive between truck and trolley. Then do the same with a crate.
- **Using:** a random-tree path search (RRT-Connect) from OMPL.
- **Done when:** it works from at least 95 of 100 different starting positions, without a knock.

### PR 26: Playing runs in the store

- **What:** the robot in the 3D store, where you can watch any saved run from any side. The robot also opens alone, and clicking a part shows its data.
- **How:** save where the robot and the parcels are during a run in a small file, and move the store's own models along with it. Play, pause, go back and slow down.
- **Using:** Three.js, `?scene=truck-unloading&run=...` and `?scene=robot`.
- **Done when:** a run looks the same in the store as in MuJoCo, still at 60 frames per second, and the rest of the store starts as quickly as before.

### PR 27: Check with real robot software

- **What:** proof that the real arm would accept these movements.
- **How:** play our paths on URSim, and compare its joint angles and timing with ours. Load the robot into MoveIt 2 and let it check the same paths for crashes. Fix our robot where they differ.
- **Using:** ROS 2, MoveIt 2 and URSim in Linux containers. This runs on the Mac when needed, not on GitHub.
- **Done when:** URSim plays 20 different picks without a safety stop, and one command repeats the check.

### PR 28: Choosing the next parcel

- **What:** the robot decides which parcel comes next, and slides the ones that are too heavy to lift.
- **How:** list what can be reached, try each one in a copy of the simulation, and take the one that disturbs the least. Drive further in as the truck empties.
- **Using:** MuJoCo. Earlier [truck unloading research](https://arxiv.org/abs/1910.09453) chooses in a similar step-by-step way.
- **Done when:** it empties a mixed truck, and it takes away the parcels on top of the marked carton in the practice scene before taking the carton itself.

### PR 29: Whole truck and its score

- **What:** the score to beat, for tidy, mixed, shifted and badly packed loads.
- **How:** unload at least 20 trucks of each kind on all cores, save the results, and play any run back in the store. Compare the speed with the 600 to 800 cases an hour of Stretch.
- **Using:** Python, one command for all runs, a results page in `docs`.
- **Done when:** the results can be repeated from their seeds, and show what costs the most time.

### PR 30: Recorded runs

- **What:** successful runs saved as training examples: pictures, joint angles, forces, an instruction and what the robot did.
- **How:** record the runs of PR 29, and change the light, colours, weights and grip a little each time. Compare MuJoCo's simple pictures with the store's nicer ones, and measure how long each takes to make.
- **Using:** the LeRobot format, Python.
- **Done when:** a recorded run plays back the same in the store, and trucks for testing are never used for training.

### PR 31: A model that reads the stack

- **What:** a model that looks at a picture of the stack and says which parcel to take next.
- **How:** ask a ready-made VLM first. Then train a small model on the choices from PR 28, and compare both with the planner.
- **Using:** a VLM, PyTorch on the Mac.
- **Done when:** we know how often each one chooses a safe parcel, on trucks it has never seen.

### PR 32: Learning by copying

- **What:** a small model that grips and pulls out a parcel from pictures alone.
- **How:** train it to repeat the recorded runs (imitation learning), first with one carton and then with more types.
- **Using:** LeRobot on the Mac.
- **Done when:** its success is measured on new trucks, and every failure can be watched in the store.

### PR 33: Learning by practice

- **What:** a model that finds better ways to free parcels that are wedged in.
- **How:** let it try many times, with points for a delivered parcel and points taken away for drops, knocks and time (reinforcement learning). It gets the positions of the parcels instead of pictures, because pictures would slow the practice down too much.
- **Using:** MuJoCo in Python, on 10 of the Mac's cores.
- **Done when:** it is compared with the planner on the same wedged parcels, and we know whether more practice would still help.

### PR 34: A small VLA

- **What:** a VLA that takes pictures and an instruction, such as "unload the blue crate", and moves the robot.
- **How:** train a ready-made one further on our runs. Start with a short run of a few hours, and do the full one of about a day only if the short one learns something.
- **Using:** [SmolVLA](https://huggingface.co/lerobot/smolvla_base) (Apache 2.0) and LeRobot on the Mac.
- **Done when:** it is measured on new trucks and new instructions.

### PR 35: Final comparison

- **What:** an honest answer to whether AI beats the planner, and where.
- **How:** give the planner and every model the same new trucks.
- **Using:** the scores below.
- **Done when:** the results, costs and failures are written down, along with what to try next.

## Only if a GPU is rented

**The rule:** these steps are done if, and only if, you decide to rent a GPU. Until then nothing is prepared for them, and PRs 16 to 35 don't depend on them.

**When to decide:** after PR 29 at the earliest, when there is something to train. Each step also has its own reason. If that reason doesn't show up in our results, the step isn't worth paying for.

| Step | Worth it if | Without a GPU |
|---|---|---|
| G1. Truck and robot in Isaac Lab, `feat/isaac-truck` | Any of G2, G3 or G4 is done, because they build on it | Everything stays in MuJoCo on the Mac |
| G2. Realistic pictures, `feat/real-pictures` | The models of PRs 31, 32 or 34 fail when light and surfaces change | Pictures from MuJoCo and the store, with varied light and colours |
| G3. Sacks that sag, `feat/soft-sacks` | Sacks cause many of the failures in PR 29 | Stiff sacks in the truck, and one soft sack at a time in a small scene |
| G4. Faster practice, `feat/fast-practice` | The model of PR 33 is still improving when the Mac's time runs out | Longer runs on the Mac, on smaller problems |
| G5. A larger VLA, `feat/larger-vla` | SmolVLA learns the job, but not well enough | SmolVLA is the final VLA |

Each step is still one pull request, and gets the next free number when it starts. If any of them is done, the comparison of PR 35 is updated.

### G1: Truck and robot in Isaac Lab

- **What:** the same truck and robot on the GPU.
- **How:** bring in the same MuJoCo files, and use Isaac Lab's MuJoCo physics, so that both behave alike.
- **Using:** Isaac Lab on a rented RTX card, set up by one script so that no paid time is lost.
- **Done when:** the tests for falling, sliding, tipping and gripping give the same results as on the Mac, and 20 runs from PR 29 end with the same score or the difference is explained.

### G2: Realistic pictures

- **What:** training pictures with real light, shadows and surfaces.
- **How:** draw the recorded runs of PR 30 again in Isaac Sim, and train the same models on them.
- **Using:** Isaac Sim, which needs a card with ray tracing.
- **Done when:** models trained on both kinds of pictures are compared on the same new pictures.

### G3: Sacks that sag

- **What:** a truck in which all sacks bend and settle.
- **How:** set their softness from a real sack, lifted by one end and hung over an edge. Then repeat the runs of PR 29 with them.
- **Using:** Isaac Lab's [soft objects](https://isaac-sim.github.io/IsaacLab/develop/source/overview/core-concepts/physical-backends/newton/supported-features.html), which are still experimental together with MuJoCo physics.
- **Done when:** a simulated sack hangs like the real one, and we know how much the score changes.

### G4: Faster practice

- **What:** practice in many trucks at the same time, also with pictures.
- **How:** move the practice of PR 33 to the GPU.
- **Using:** Isaac Lab.
- **Done when:** it is compared with PR 33 on the same trucks, along with what the extra practice cost.

### G5: A larger VLA

- **What:** a VLA that is several times larger than SmolVLA.
- **How:** train it further on the same runs as in PR 34.
- **Using:** [pi0.5](https://huggingface.co/lerobot/pi05_base) (Gemma licence) and LeRobot. This step doesn't need G1.
- **Done when:** both VLAs are measured on the same new trucks and instructions.

### Which GPU, and what it costs

| For | Card | Price per hour |
|---|---|---|
| G1 to G4 | An RTX card with at least 16 GB, such as the RTX 4090. Isaac Sim [doesn't support](https://docs.isaacsim.omniverse.nvidia.com/latest/installation/requirements.html) the A100 or H100. | About [$0.35 to $0.90](https://www.synpixcloud.com/blog/cloud-gpu-pricing-comparison-2026) |
| G5 | A card with 40 GB, such as the A100, because pi0.5 [barely fits](https://huggingface.co/docs/lerobot/main/hardware_guide) into 24 GB | About [$1.20 to $2.10](https://dev.to/wayne_lay_957709c8ebac47a/gpu-cloud-pricing-comparison-for-december-2026-six-providers-one-table-1hg7) |

For example, 20 hours on an RTX 4090 cost about $7 to $18. How many hours each step needs isn't known yet, so agree on a limit before renting.

## Scores

| Score | How it is counted |
|---|---|
| Speed | Parcels per hour, in simulated time |
| Drops | Parcels that fall more than 10 cm without being held |
| Damage | Parcels that land harder than after a fall of 30 cm, or carry more than their limit |
| Knocks | Times that the arm or base hits something |
| Left behind | Parcels that it can't unload |

The limits for drops and damage are estimates.

## Cost

PRs 15 to 35 need no rented computer. Steps G1 to G5 cost what is listed above, and only if you choose them. PR 31 may cost a little if the ready-made VLM is a paid online one.

## Risks

| Risk | Plan |
|---|---|
| The gripper gets heavier or longer than planned | Weigh it in PR 21, before anything depends on it. Every extra kilogram means fewer parcels that it can lift. |
| Heavy crates overload the wrist | Stand a little to the side of the crate, move gently, and slide what is too heavy |
| Live physics gets too slow with detailed crates and the robot | Measure the speed in every PR from 17 on, and free fewer parcels at a time |
| The truck in Python drifts away from the one in the store | Both come from the same data and the same script, and a test compares them |
| ROS 2 or URSim don't run well on the Mac | They are only used for checking, so nothing else has to wait for them |
| Training on the Mac takes too long | Start with short runs and small problems, and use the results to decide about a GPU |
| No GPU is rented | Nothing stops. We miss realistic light, trucks full of soft sacks, faster practice and the larger VLA, and the final comparison says so. |
| The robot learns tricks that only work in simulation | Check the physics with formulas and real measurements, and change weights, grip and light during training |
| Training doesn't beat the planner | That is a useful answer too, and the planner's robot still works |

## Not included yet

- **Live physics in the browser.** It would be fast enough, so it can still be added later for playing.
- **A truck full of sacks that sag.** They stay stiff, in the shape they settled into, unless step G3 is done.
- **Tearing, crushing and bouncing.** Damage is counted from how hard a parcel lands.
- **People near the robot.** It works alone behind a closed area.
- **Bringing the trolleys to the shelves.** The full trolley is where this job ends.

## Sources

Facts about the store and its parcels are in the [research and roadmap](darkstore-plan.md) and the [3D build plan](3d-build-plan.md).

- Bases that were compared: [Clearpath Ridgeback](https://clearpathrobotics.com/ridgeback-indoor-robot-platform/) and [MiR250](https://cdn.elmark.com.pl/34520)
- Lift tables for 1,000 kg that rise 1 m: [Safelift](https://lntsufin.com/product/safelift-scissor-lift-table-1000-kg/17172-11039), 385 mm high when folded, and [SKF](https://lntsufin.com/product/skf-scissor-lift-table-1000-kg/17384-1654), 420 mm, both from search excerpts
- An open project that trains a KUKA arm to unload a stack in simulation: [RL for unloading from pixels](https://github.com/VittorioGiammarino/RL-for-unloading-from-pixels)
