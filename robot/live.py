"""
Opens a loaded truck in MuJoCo's own window, where parcels can be pulled around with the mouse:

    npm run live                 a mixed load
    npm run live -- shifted 3    any other load of the store
"""

import argparse
import time

import mujoco
import mujoco.viewer

from robot.truck import Truck, truck_loads, write_truck

FRAME = 1 / 60
# When the simulation is further behind the clock than this, in seconds, it goes on from there. Otherwise
# it would spend all its time on catching up.
MOST_BEHIND = 0.1
# How often to write down the speed, in seconds.
NEWS_EVERY = 0.5
# What someone holds with the mouse, and where.
HELD = ["select", "active", "active2", "localpos", "localmass", "refpos", "refquat", "refselpos", "scale"]


def run(truck: Truck, window, now=time.perf_counter, wait=time.sleep) -> None:
    """Keeps the truck in step with the clock until the window is closed."""
    shown = truck.model
    clock, simulated = now(), truck.data.time
    news, news_time = clock, simulated
    while window.is_running():
        began = now()
        # Shows where everything is, and takes over what the mouse pulls at.
        window.sync()
        if began - news >= NEWS_EVERY:
            speed = (truck.data.time - news_time) / (began - news)
            window.set_texts((None, mujoco.mjtGridPos.mjGRID_BOTTOMLEFT, *words(truck, speed)))
            news, news_time = began, truck.data.time
        if began - clock - (truck.data.time - simulated) > MOST_BEHIND:
            clock, simulated = began, truck.data.time
        while truck.data.time - simulated < began + FRAME - clock and now() - began < MOST_BEHIND:
            truck.step()
            if truck.model is not shown:
                shown = show(window, truck)
        wait(max(0, FRAME - (now() - began)))


def show(window, truck: Truck) -> mujoco.MjModel:
    """Gives the window the new model that the truck gets when parcels are let go. Whoever holds a parcel keeps it."""
    held = {name: copied(getattr(window.perturb, name)) for name in HELD}
    # MuJoCo has no public way to do this without closing the window. There is none if someone just closed it.
    if simulate := window._get_sim():
        simulate.load(truck.model, truck.data, "")
    with window.lock():
        for name, value in held.items():
            setattr(window.perturb, name, value)
    return truck.model


def copied(value):
    return value.copy() if hasattr(value, "copy") else value


def words(truck: Truck, speed: float) -> tuple[str, str]:
    """What the corner of the window says, in two columns."""
    lines = {
        "Pick a parcel": "double-click it",
        "Lift it": "Ctrl, and drag with the right button",
        "Pull it out": "Ctrl and Shift, and drag with the right button",
        "Turn it": "Ctrl, and drag with the left button",
        "Look around": "drag, or scroll",
        "Free to move": f"{truck.free.sum()} of {len(truck.names)}. The dark ones are fixed.",
        "Speed": f"{speed:.1f} times real time",
    }
    return "\n".join(lines), "\n".join(lines.values())


def main() -> None:
    parser = argparse.ArgumentParser(prog="npm run live --", description="Opens a loaded truck, with live physics.")
    parser.add_argument("load", nargs="?", default="mixed", help=f"how it is loaded: {', '.join(truck_loads())}")
    parser.add_argument("seed", nargs="?", type=int, default=1, help="1 to 5 are the loads of the store. Others take minutes to make.")
    chosen = parser.parse_args()
    try:
        truck = Truck(write_truck(chosen.load, chosen.seed))
    except ValueError as problem:
        parser.error(str(problem))
    with mujoco.viewer.launch_passive(truck.model, truck.data, show_left_ui=False, show_right_ui=False) as window:
        with window.lock():
            # From behind the truck, a little to the side.
            window.cam.lookat = [truck.door - 0.4, 0, 0.7]
            window.cam.distance, window.cam.azimuth, window.cam.elevation = 4.2, 160, -12
        run(truck, window)


if __name__ == "__main__":
    main()
