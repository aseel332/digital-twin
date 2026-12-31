import functools
import json
import subprocess
import time
from pathlib import Path

import mujoco
import numpy as np
import pytest

from robot.truck import ROOT, TOUCHING, Truck, truck_loads, write_truck

GRAVITY = 9.81


@functools.cache
def file_of(pattern: str, seed: int = 1) -> Path:
    return write_truck(pattern, seed)


def saved(pattern: str, seed: int = 1) -> list:
    return json.loads((ROOT / "data" / "loads.json").read_text())["loads"][pattern][seed - 1]["parcels"]


def rest(truck: Truck, seconds: float) -> None:
    for _ in range(round(seconds / truck.model.opt.timestep)):
        truck.step()


def pull(truck: Truck, i: int, out: float, up: float, seconds: float) -> None:
    """Pulls a parcel towards the door and up. Both are shares of its weight."""
    for _ in range(round(seconds / truck.model.opt.timestep)):
        body = truck.model.body(truck.names[i])
        weight = body.mass[0] * GRAVITY
        truck.data.xfrc_applied[body.id, :3] = [out * weight, 0, up * weight]
        truck.step()
    truck.data.xfrc_applied[:] = 0


def at_the_door(truck: Truck, count: int) -> np.ndarray:
    """Parcels that nothing is in front of, the highest first."""
    where = truck.extents()
    return np.argsort(-where[:, 3] - 0.5 * where[:, 5])[:count]


def at_the_edge(truck: Truck) -> int:
    """The highest one that can move and reaches in among the fixed ones."""
    where = truck.extents()
    return int(np.argmax(np.where(truck.free & (where[:, 0] < truck.edge), where[:, 5], -np.inf)))


class TestLoads:
    @pytest.mark.parametrize("pattern", truck_loads())
    def test_has_the_parcels_of_the_store_in_the_same_places(self, pattern):
        truck = Truck(file_of(pattern))
        parcels = saved(pattern)
        assert len(truck.names) == len(parcels)
        # The plan's y runs the other way. See the table in AGENTS.md.
        places = [[x, -y, up] for _, _, x, y, up, *_ in parcels]
        assert np.abs(np.array([truck.data.body(name).xpos for name in truck.names]) - places).max() < 1e-4

    def test_can_not_open_a_load_that_does_not_exist(self):
        for pattern in ["upside-down", "dry"]:
            with pytest.raises(ValueError, match="Choose from tidy, mixed, shifted, messy"):
                write_truck(pattern, 1)
        with pytest.raises(ValueError, match="whole number from 1"):
            write_truck("mixed", 0)

    @pytest.mark.parametrize("pattern", truck_loads())
    def test_stays_where_it_is_when_nobody_touches_it(self, pattern):
        truck = Truck(file_of(pattern))
        before = truck.extents()
        rest(truck, 10)
        assert np.abs(truck.extents() - before).max() < 0.003
        assert truck.data.time == pytest.approx(10)


    def test_drops_what_is_pulled_out_onto_the_floor_of_the_store(self):
        truck = Truck(file_of("mixed"))
        i = int(at_the_door(truck, 1)[0])
        pull(truck, i, 1, 0.7, 0.6)
        rest(truck, 2.5)
        layout = json.loads((ROOT / "data" / "layout.json").read_text())
        low = truck.extents()[i]
        assert low[0] > truck.door
        assert low[2] == pytest.approx(-layout["types"]["truck"]["inside"]["up"], abs=0.01)


class TestPhysics:
    def test_uses_the_same_mujoco_as_the_script_that_loads_the_truck(self):
        package = json.loads((ROOT / "node_modules" / "@mujoco" / "mujoco" / "package.json").read_text())
        assert package["version"] == mujoco.__version__

    @pytest.mark.parametrize("pattern", ["mixed", "shifted"])
    def test_agrees_with_the_simulation_that_loaded_the_truck(self, pattern):
        """Both pull the same parcel out of the same truck. After four seconds, everything lies in the same place."""
        file = file_of(pattern)
        i = int(at_the_door(Truck(file), 1)[0])
        model = mujoco.MjModel.from_xml_path(str(file))
        data = mujoco.MjData(model)
        body = i + 1
        weight = model.body_mass[body] * GRAVITY
        task = {"body": body, "force": [0.8 * weight, 0, 0.5 * weight], "pulled": 100, "steps": 1000}
        node = subprocess.Popen(["node", "tests/robot/in-node.ts", str(file), json.dumps(task)], cwd=ROOT, stdout=subprocess.PIPE, text=True)
        start = data.qpos.reshape(-1, 7)[:, :3].copy()
        for step in range(task["steps"]):
            data.xfrc_applied[body, :3] = task["force"] if step < task["pulled"] else 0
            mujoco.mj_step(model, data)
        in_python = data.qpos.reshape(-1, 7)[:, :3]
        in_node = np.array(json.loads(node.communicate()[0])).reshape(-1, 7)[:, :3]
        assert np.linalg.norm(in_python[i] - start[i]) > 0.1
        # What falls out of the truck tumbles, and the smallest difference makes it land in another way.
        inside = in_python[:, 2] > -0.05
        assert inside.sum() > 100
        assert np.linalg.norm(in_python - in_node, axis=1)[inside].max() < 0.005

    def test_gives_the_same_result_from_the_same_start(self):
        results = []
        for _ in range(2):
            truck = Truck(file_of("mixed"))
            for i in [*at_the_door(truck, 2), at_the_edge(truck)]:
                pull(truck, i, 0.9, 0.9, 0.4)
            rest(truck, 0.5)
            results.append((truck.free.copy(), truck.data.qpos.copy(), truck.data.qvel.copy()))
        first, second = results
        # Some were let go on the way, so that is the same too.
        assert first[0].sum() > Truck(file_of("mixed")).free.sum()
        for one, other in zip(first, second):
            assert np.array_equal(one, other)

    @pytest.mark.parametrize("pattern", truck_loads())
    def test_keeps_up_with_real_time(self, pattern):
        truck = Truck(file_of(pattern))
        began = time.perf_counter()
        for i in at_the_door(truck, 4):
            pull(truck, i, 0.8, 0.6, 0.5)
        assert truck.data.time / (time.perf_counter() - began) > 1


class TestFixedParcels:
    @pytest.mark.parametrize("pattern", ["mixed", "shifted", "messy"])
    def test_make_no_difference_to_what_moves(self, pattern):
        truck, whole = Truck(file_of(pattern)), Truck(file_of(pattern), free=99)
        assert truck.free.sum() < len(truck.names) / 2
        assert whole.free.all()
        for i in at_the_door(truck, 3):
            for each in (truck, whole):
                pull(each, i, 0.9, 0.7, 0.4)
        for each in (truck, whole):
            rest(each, 1)
        assert truck.moved().sum() >= 3
        assert np.array_equal(truck.moved(), whole.moved())

    def test_never_touched_something_that_has_moved(self):
        truck = Truck(file_of("mixed"))
        start = truck.extents()
        let_go = 0
        for _ in range(4):
            free = truck.free.sum()
            pull(truck, at_the_edge(truck), 0.9, 1.1, 0.3)
            let_go += truck.free.sum() > free
            moved, fixed = start[truck.moved()], start[~truck.free]
            if len(moved) and len(fixed):
                assert fixed[:, 3].max() < moved[:, 0].min() - TOUCHING
        assert let_go >= 2


def small_truck(folder: Path, boxes: dict[str, tuple[float, float]], long: float = 4) -> Path:
    """An empty truck with a few boxes of 40 cm in it, each at an x and a height. Its door is at 0."""
    parcels = "".join(
        f'<body name="{name}" pos="{x} 0 {up + 0.2}"><freejoint/><geom type="box" size="0.2 0.2 0.2" mass="8" friction="0.3" rgba="0.8 0.6 0.4 1"/></body>'
        for name, (x, up) in boxes.items()
    )
    file = folder / "small.xml"
    file.write_text(
        '<mujoco><option timestep="0.004" integrator="implicitfast" cone="elliptic" impratio="100"/><worldbody>'
        f'<geom name="truck-floor" type="box" friction="0.3" size="{long / 2} 1 0.05" pos="{-long / 2} 0 -0.05"/>'
        f'<geom name="ground" type="box" size="9 9 0.05" pos="0 0 -0.95"/>{parcels}</worldbody></mujoco>'
    )
    return file


class TestSmallTruck:
    ROW = {"first": (-0.3, 0), "second": (-0.75, 0), "third": (-1.2, 0), "fourth": (-1.65, 0), "fifth": (-2.6, 0), "last": (-3.6, 0)}

    def test_fixes_what_is_far_from_the_door(self, tmp_path):
        truck = Truck(small_truck(tmp_path, self.ROW))
        assert truck.door == 0
        # The front of the third is 1 m from the door, and that of the fourth 1.45 m.
        assert truck.free.tolist() == [True, True, True, False, False, False]
        assert truck.model.njnt == 3
        colours = [truck.model.geom(truck.model.body(name).geomadr[0]).rgba[0] for name in truck.names]
        assert colours[0] > colours[-1] * 1.5

    def test_lets_go_of_the_next_slice_only_when_something_near_it_moves(self, tmp_path):
        truck = Truck(small_truck(tmp_path, self.ROW))
        pull(truck, 0, 1, 0.5, 1)
        assert truck.moved().tolist() == [True, False, False, False, False, False]
        assert truck.free.sum() == 3
        # The third reaches past 1.2 m, so everything up to 1.8 m is let go.
        before = truck.extents()
        pull(truck, 2, 0.8, 0.5, 0.2)
        assert truck.free.tolist() == [True, True, True, True, False, False]
        assert np.abs(truck.extents() - before)[3:].max() < 0.001
        # Now the fourth can move too, and has its own colour again.
        assert truck.model.geom(truck.model.body("fourth").geomadr[0]).rgba[0] == pytest.approx(0.8)
        pull(truck, 3, 0.8, 0.5, 0.3)
        assert truck.moved()[3]

    def test_keeps_the_speed_of_everything_when_it_lets_go(self, tmp_path):
        truck, whole = Truck(small_truck(tmp_path, self.ROW)), Truck(small_truck(tmp_path, self.ROW), free=9)
        for each in (truck, whole):
            pull(each, 2, 0.8, 0.5, 0.12)
        assert truck.free.sum() == 4
        # At this speed, it would be centimetres behind if it had been stopped.
        assert truck.data.body("third").cvel[3] > 0.5
        assert np.abs(truck.extents() - whole.extents()).max() < 0.0005
        assert truck.data.time == pytest.approx(0.12)

    def test_wakes_what_loses_its_support(self, tmp_path):
        truck = Truck(small_truck(tmp_path, {"low": (-0.4, 0), "high": (-0.45, 0.4)}))
        rest(truck, 1)
        assert (truck.data.tree_asleep >= 0).all()
        pull(truck, 0, 1.6, 0, 0.5)
        rest(truck, 1)
        low, high = truck.extents()
        assert low[2] < -0.5
        # It fell onto the floor of the truck, or out of it.
        assert high[2] < 0.02

    def test_lands_on_the_ground_as_fast_as_in_real_life(self, tmp_path):
        truck = Truck(small_truck(tmp_path, {"box": (1, 0)}, long=0.5), free=9)
        rest(truck, 0.4)
        assert -truck.extents()[0, 2] == pytest.approx(GRAVITY * 0.4**2 / 2, rel=0.02)
        rest(truck, 1)
        assert truck.extents()[0, 2] == pytest.approx(-0.9, abs=0.002)
