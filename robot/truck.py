"""The loaded truck as a live simulation, with the same parcels in the same places as in the 3D store."""

import json
import subprocess
from pathlib import Path

import mujoco
import numpy as np

ROOT = Path(__file__).parent.parent

# Parcels this close to the door can move from the start, in metres.
FREE_AT_FIRST = 1.2
# When something next to a fixed parcel moves, everything this much further in is let go as well.
SLICE = 0.6
# Further than this from where it was counts as moved.
MOVED = 0.02
# Parcels that are closer than this may touch.
TOUCHING = 0.01
# How many steps to take between two looks at what has moved.
LOOK_EVERY = 5
# What is slower than this, in metres per second, falls asleep and costs no time until something
# touches it. MuJoCo's own 0.001 keeps whole stacks awake, because one parcel in them always trembles.
STILL = 0.003
# Fixed parcels are drawn darker.
SHADE = 0.45


def truck_loads() -> list[str]:
    """The ways in which a truck can be loaded, from easy to hard."""
    return list(json.loads((ROOT / "data" / "parcels.json").read_text())["loads"])


def write_truck(pattern: str, seed: int) -> Path:
    """Lets the script that loads the trucks write one of them as a MuJoCo file, so that there is only one truck."""
    if pattern not in truck_loads():
        raise ValueError(f'There is no truck load "{pattern}". Choose from {", ".join(truck_loads())}')
    done = subprocess.run(
        ["node", "scripts/truck.ts", pattern, str(seed)], cwd=ROOT, capture_output=True, text=True
    )
    if done.returncode:
        reasons = [line for line in done.stderr.splitlines() if line.startswith("Error: ")]
        raise ValueError(reasons[0].removeprefix("Error: ") if reasons else done.stderr)
    return ROOT / "exports" / f"{pattern}-{seed}.xml"


class Truck:
    """
    A truck that can be unloaded. Its door is at the high end of x.

    Simulating every parcel takes longer than real time. So only those near the door
    can move, and the others are as fixed as the walls. They are let go, a slice of the
    truck at a time, as soon as something that they could be touching has moved.

    `model` and `data` are MuJoCo's own. Both are replaced when parcels are let go, so
    always read them from here instead of keeping them.
    """

    def __init__(self, file: Path, free: float = FREE_AT_FIRST):
        self.spec = mujoco.MjSpec.from_file(str(file))
        self.spec.option.enableflags |= mujoco.mjtEnableBit.mjENBL_SLEEP
        self.spec.option.sleep_tolerance = STILL
        parcels = [body for body in self.spec.bodies if body.joints]
        self.names = [body.name for body in parcels]
        self.model = self.spec.compile()
        self.data = mujoco.MjData(self.model)
        mujoco.mj_forward(self.model, self.data)

        # Bodies and parts keep their numbers when parcels are fixed or let go.
        self._ids = np.array([self.model.body(name).id for name in self.names])
        self._parts = np.flatnonzero(np.isin(self.model.geom_bodyid, self._ids))
        self._first = np.searchsorted(self.model.geom_bodyid[self._parts], self._ids)
        self._start = self.extents()
        self.door = max(part.pos[0] + part.size[0] for part in self.spec.worldbody.geoms if part.name.startswith("truck-floor"))

        self.steps = 0
        self.free = np.ones(len(parcels), dtype=bool)
        self.edge = self.door - free
        self._colours = {}
        for i in np.flatnonzero(self._start[:, 3] <= self.edge):
            self._fix(i)
        self._rebuild()

    def step(self) -> None:
        """Moves everything on by one step of `model.opt.timestep` seconds."""
        mujoco.mj_step(self.model, self.data)
        self.steps += 1
        if self.steps % LOOK_EVERY == 0:
            self._let_go()

    def extents(self) -> np.ndarray:
        """The lowest and the highest x, y and z of each parcel, as six numbers."""
        turns = self.data.geom_xmat[self._parts].reshape(-1, 3, 3)
        boxes = self.model.geom_aabb[self._parts]
        middles = self.data.geom_xpos[self._parts] + np.einsum("nij,nj->ni", turns, boxes[:, :3])
        halves = np.einsum("nij,nj->ni", np.abs(turns), boxes[:, 3:])
        low = np.minimum.reduceat(middles - halves, self._first)
        high = np.maximum.reduceat(middles + halves, self._first)
        return np.hstack([low, high])

    def moved(self) -> np.ndarray:
        """Which parcels are no longer where they were loaded."""
        return np.abs(self.extents() - self._start).max(axis=1) > MOVED

    def _let_go(self) -> None:
        """Lets go of the next slices, if something moved that parcels in them could be touching."""
        if self.free.all():
            return
        now = self.extents()
        moved = np.abs(now - self._start).max(axis=1) > MOVED
        if not moved.any():
            return
        # The end that points to the cab, where it was and where it is now.
        furthest_in = min(self._start[moved, 0].min(), now[moved, 0].min())
        edge = self.edge
        while edge > furthest_in - TOUCHING:
            edge -= SLICE
        self.edge = edge
        waiting = np.flatnonzero(~self.free & (self._start[:, 3] > edge))
        if waiting.size:
            for i in waiting:
                self._free(i)
            self._rebuild()

    def _fix(self, i: int) -> None:
        body = self.spec.body(self.names[i])
        for joint in body.joints:
            self.spec.delete(joint)
        self._colours[i] = [part.rgba.copy() for part in body.geoms]
        for part in body.geoms:
            part.rgba[:3] *= SHADE
        self.free[i] = False

    def _free(self, i: int) -> None:
        body = self.spec.body(self.names[i])
        body.add_freejoint()
        for part, colour in zip(body.geoms, self._colours.pop(i)):
            part.rgba = colour
        self.free[i] = True

    def _rebuild(self) -> None:
        """Makes a new model, with everything where it is now and just as fast."""
        self.model, self.data = self.spec.recompile(self.model, self.data)
        mujoco.mj_forward(self.model, self.data)
