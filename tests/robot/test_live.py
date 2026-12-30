from contextlib import nullcontext
from types import SimpleNamespace

import numpy as np
import pytest

from robot import live


class Clock:
    """A clock that only moves on when something waits or works."""

    def __init__(self):
        self.time = 100.0

    def now(self) -> float:
        return self.time

    def wait(self, seconds: float) -> None:
        self.time += seconds


class Truck:
    """Takes steps of 4 ms, each of which costs some time on the clock."""

    def __init__(self, clock: Clock, cost: float):
        self.clock, self.cost = clock, cost
        self.model = object()
        self.data = SimpleNamespace(time=0.0)
        self.names = ["one", "two", "three"]
        self.free = np.array([True, True, False])

    def step(self) -> None:
        self.data.time += 0.004
        self.clock.time += self.cost


class Window:
    def __init__(self, clock: Clock, seconds: float):
        self.clock, self.until = clock, clock.time + seconds
        self.frames, self.shown, self.said = 0, [], []
        self.perturb = SimpleNamespace(select=0, active=0, active2=0, localpos=np.zeros(3), localmass=0.0, refpos=np.zeros(3), refquat=np.zeros(4), refselpos=np.zeros(3), scale=0.0)

    def is_running(self) -> bool:
        return self.clock.time < self.until

    def sync(self) -> None:
        self.frames += 1

    def lock(self):
        return nullcontext()

    def set_texts(self, texts) -> None:
        self.said.append(texts)

    def _get_sim(self):
        return self

    def load(self, model, data, path) -> None:
        """MuJoCo's own window lets go of everything here too."""
        self.shown.append(model)
        self.perturb.select = self.perturb.active = 0
        self.perturb.refselpos[:] = 0


def opened(cost: float, seconds: float = 5):
    clock = Clock()
    truck, window = Truck(clock, cost), Window(clock, seconds)
    live.run(truck, window, clock.now, clock.wait)
    return truck, window


def test_runs_as_fast_as_the_clock():
    truck, window = opened(cost=0.001)
    assert truck.data.time == pytest.approx(5, abs=0.05)
    assert window.frames == pytest.approx(5 * 60, abs=5)
    assert "1.0 times real time" in window.said[-1][3]


def test_goes_on_slowly_when_the_physics_can_not_keep_up():
    truck, window = opened(cost=0.008)
    # Every step takes twice as long as it should.
    assert truck.data.time == pytest.approx(2.5, abs=0.1)
    assert all("0.5 times real time" in right for *_, right in window.said)
    # The picture still moves on.
    assert window.frames > 40


def test_does_not_race_to_catch_up_after_a_pause():
    clock = Clock()
    truck, window = Truck(clock, 0.001), Window(clock, 5)
    usual = window.sync

    def sync():
        usual()
        if window.frames == 60:
            clock.time += 2

    window.sync = sync
    live.run(truck, window, clock.now, clock.wait)
    assert truck.data.time == pytest.approx(3, abs=0.2)


def test_shows_the_new_model_when_parcels_are_let_go_and_keeps_what_is_held():
    clock = Clock()
    truck, window = Truck(clock, 0.001), Window(clock, 1)
    first, second = truck.model, object()
    window.perturb.select, window.perturb.active = 2, 1
    window.perturb.refselpos[:] = [1, 2, 3]
    usual = truck.step

    def step():
        usual()
        if truck.data.time > 0.5:
            truck.model = second

    truck.step = step
    live.run(truck, window, clock.now, clock.wait)
    assert first is not second
    assert window.shown == [second]
    assert (window.perturb.select, window.perturb.active) == (2, 1)
    assert window.perturb.refselpos.tolist() == [1, 2, 3]


def test_says_how_to_pull_and_what_can_move():
    left, right = live.words(Truck(Clock(), 0), 0.96)
    assert len(left.splitlines()) == len(right.splitlines())
    assert "2 of 3" in right
    assert "1.0 times" in right


def test_knows_the_parts_of_the_window_that_are_not_public():
    """They may change with a new version of MuJoCo, which nothing else would notice."""
    assert callable(live.mujoco.viewer.Handle._get_sim)
    assert callable(live.mujoco.viewer._Simulate.load)
    for name in live.HELD:
        assert hasattr(live.mujoco.MjvPerturb(), name), name
