"""Every kind of fruit and vegetable, as curved surfaces with painted skins. Sizes are typical for Indian shops."""

import numpy as np

from noise import cells, clouds, noise
from surfaces import TAU, Model, Skin, ball, colour, mix, place, rounded, smooth, stack, straight, tube

GREEN_STEM = colour('#6f8f3a')


# Parts that several vegetables share.


def leaf(length, width, bend=0.0, cup=0.0, wave=0.0, point=0.6, seed=0):
    """A leaf from its stalk at the origin towards the front. `bend` curls it up, `cup` lifts its sides."""

    def shape(u, v):
        across = 1 - 2 * u
        half = width / 2 * np.sin(np.pi * np.clip(v, 0, 1) ** point) ** 0.8
        ripple = wave * noise(stack(across * 3, v * 7, 0), 1.0, seed) * np.abs(across)
        return stack(across * half, bend * length * v**2 + cup * half * across**2 + ripple, v * length)

    return shape


def veins(base, pale, ribs=7, strength=0.7):
    """Leaf paint: a pale middle, with pale side veins that slant forwards."""

    def paint(points, u, v):
        off = np.abs(1 - 2 * u)
        middle = smooth(0.09, 0.02, off * (0.4 + v))
        side = smooth(0.93, 1.0, np.cos(TAU * (v * ribs - off * 1.6))) * (1 - v * 0.4)
        spots = clouds(stack(u * 4, v * 9, 0), 1.0, 5)
        return mix(mix(base * (1 + 0.14 * spots[..., None]), pale, side * strength * 0.6), pale, middle * strength)

    return paint


def plain(base, spread=0.1, size=0.004, seed=3):
    """One colour with faint clouds in it."""
    return lambda points, u, v: base * (1 + spread * clouds(points, size, seed)[..., None])


def stub(length, thick, position=(0, 0, 0), turn=(0, 0, 0), shade=GREEN_STEM, bend=0.0, share=0.12):
    """A cut stalk that points up."""

    def line(v):
        return stack(bend * v**2, v * length, 0)

    return Skin(
        tube(line, lambda u, v: thick * (1.12 - 0.25 * smooth(0, 0.5, v)) * rounded(v, 0, 0.12)),
        lambda points, u, v: mix(shade * (1 + 0.15 * noise(points, 0.003)[..., None]), colour('#c9b98a'), smooth(0.93, 1, v)),
        (8, 4), [place(position, turn)], share, least=(4, 1),
    )


def star(count, length, width, position, slope, shade, bend=0.0, share=0.12):
    """Small leaves around a stalk, which hang down by `slope`."""
    around = [place(position, (slope + 0.12 * np.sin(5 * i), TAU * i / count, 0)) for i in range(count)]
    return Skin(leaf(length, width, bend, cup=0.25), veins(shade, shade * 1.25, 5, 0.3), (2, 4), around, share, least=(1, 2))


# Round ones.


def potato():
    eyes = np.array([[0.6, 0.5, 0.6], [-0.7, 0.4, 0.3], [0.1, 0.9, -0.5], [-0.3, -0.8, 0.5], [0.8, -0.3, -0.5], [-0.5, 0.2, -0.85], [0.2, 0.3, 0.93]])
    eyes /= np.linalg.norm(eyes, axis=-1, keepdims=True)

    def dents(d):
        return sum(np.exp(-((np.arccos(np.clip(d @ eye, -1, 1)) / 0.13) ** 2)) for eye in eyes)

    def shape(u, v):
        d = ball(u, v)
        grown = 1 + 0.1 * noise(d, 1.1, 4) + 0.035 * noise(d, 0.45, 9) - 0.045 * dents(d)
        return d * grown[..., None] * np.array([0.028, 0.025, 0.037])

    def paint(points, u, v):
        d = points / np.array([0.028, 0.025, 0.037])
        d = d / np.linalg.norm(d, axis=-1, keepdims=True)
        skin = mix(colour('#c79d68'), colour('#a37a48'), 0.5 + 0.9 * clouds(points, 0.03, 2))
        skin = mix(skin, colour('#7f6040'), smooth(0.25, 0.6, clouds(points, 0.012, 7)) * 0.7)
        skin = mix(skin, colour('#5f452b'), smooth(0.78, 0.95, 1 - cells(points, 0.0035, 1)) * 0.5)
        return mix(skin, colour('#6b4f33'), dents(d) * 0.6)

    return Model([Skin(shape, paint, (18, 12), least=(8, 5))], 0.85)


def tomato():
    def shape(u, v):
        d = ball(u, v)
        lobes = 1 + 0.035 * np.cos(5 * TAU * u) * smooth(0.45, 0.95, v) + 0.02 * noise(d, 0.9, 3)
        dimple = 0.009 * np.exp(-(((1 - v) / 0.11) ** 2)) + 0.003 * np.exp(-((v / 0.07) ** 2))
        return d * lobes[..., None] * np.array([0.0305, 0.0265, 0.0305]) - stack(0, dimple * np.sign(v - 0.5), 0)

    def paint(points, u, v):
        red = mix(colour('#c41f10'), colour('#d9420f'), 0.4 + clouds(points, 0.03, 1))
        ripening = smooth(0.8, 1.0, v + 0.05 * noise(points, 0.008, 6))
        return mix(red, colour('#d98a2b'), ripening * 0.75)

    return Model(
        [
            Skin(shape, paint, (18, 11), least=(8, 5)),
            star(6, 0.021, 0.0055, (0, 0.0178, 0), -0.25, colour('#4c7a2a'), bend=0.35),
            stub(0.009, 0.0018, (0, 0.017, 0), shade=colour('#5c8234')),
        ],
        0.24,
    )


def capsicum(flesh, dark):
    def shape(u, v):
        d = ball(u, v)
        lobes = 1 + (0.03 + 0.09 * v) * np.cos(4 * TAU * u) * np.sin(np.pi * v) + 0.03 * noise(d, 0.8, 2)
        taper = 0.82 + 0.26 * smooth(0.1, 0.75, v)
        dimple = 0.02 * np.exp(-(((1 - v) / 0.13) ** 2)) - 0.012 * np.exp(-((v / 0.12) ** 2))
        wide = np.abs(np.sin(np.pi * v)) ** 0.72
        return stack(np.sin(TAU * u) * wide * lobes * taper * 0.037, d[..., 1] * 0.043 - dimple, np.cos(TAU * u) * wide * lobes * taper * 0.037)

    def paint(points, u, v):
        skin = mix(flesh, dark, 0.35 + 0.7 * clouds(points, 0.03, 8))
        return mix(skin, dark, smooth(0.75, 1.0, -np.cos(4 * TAU * u)) * 0.35)

    return lambda: Model(
        [
            Skin(shape, paint, (24, 11), least=(8, 5)),
            stub(0.026, 0.0045, (0, 0.022, 0), shade=colour('#5f8b35'), bend=0.007),
        ],
        0.22,
    )


def garlic():
    def shape(u, v):
        bulb = 0.0265 * np.interp(v, [0, 0.03, 0.12, 0.3, 0.48, 0.62, 0.74, 0.86, 1], [0, 0.45, 0.86, 1, 0.86, 0.55, 0.27, 0.17, 0.12])
        cloves = 1 + 0.07 * np.abs(np.sin(4.5 * TAU * u)) * np.sin(np.pi * np.clip(v / 0.75, 0, 1))
        lean = 0.004 * smooth(0.6, 1, v)
        return stack(np.sin(TAU * u) * bulb * cloves + lean, (v - 0.42) * 0.05, np.cos(TAU * u) * bulb * cloves)

    def paint(points, u, v):
        streaks = noise(stack(np.sin(TAU * u) * 6, v * 0.8, np.cos(TAU * u) * 6), 0.35, 3)
        skin = mix(colour('#f1ece2'), colour('#d3c6b6'), 0.35 + 0.5 * clouds(points, 0.01, 5))
        skin = mix(skin, colour('#a98aa0'), smooth(0.2, 0.8, streaks) * 0.5)
        skin = mix(skin, colour('#cdbfa8'), smooth(0.86, 1, np.abs(np.cos(4.5 * TAU * u))) * 0.5)
        return mix(skin, colour('#9c8257'), smooth(0.05, 0.0, v))

    return Model([Skin(shape, paint, (18, 12), least=(8, 6))], 0.7)


def beetroot():
    def shape(u, v):
        d = ball(u, v)
        width = 0.036 * np.interp(v, [0, 0.12, 0.24, 0.36, 0.55, 0.75, 0.9, 1], [0.02, 0.05, 0.2, 0.68, 1, 0.92, 0.5, 0.12])
        bumps = 1 + 0.05 * noise(d, 0.6, 1)
        return stack(np.sin(TAU * u) * width * bumps, (v - 0.6) * 0.098, np.cos(TAU * u) * width * bumps)

    def paint(points, u, v):
        skin = mix(colour('#5a1f2c'), colour('#3c1420'), 0.5 + clouds(points, 0.015, 3))
        rings = smooth(0.6, 1, np.sin(v * 160 + 3 * noise(points, 0.01, 4))) * smooth(0.65, 0.95, v)
        return mix(mix(skin, colour('#8a5a4c'), rings * 0.6), colour('#77543f'), smooth(0.2, 0.7, clouds(points, 0.02, 9)) * 0.45)

    stalks = [stub(0.03, 0.0032, (0.005 * np.sin(a), 0.036, 0.005 * np.cos(a)), (0.25 * np.cos(a), 0, -0.25 * np.sin(a)), colour('#8c2743'), share=0.08) for a in (0.3, 1.6, 2.9, 4.4, 5.5)]
    return Model([Skin(shape, paint, (18, 13), least=(8, 6)), *stalks], 0.75)


def amla():
    def shape(u, v):
        d = ball(u, v)
        return d * (1 - 0.02 * smooth(0.8, 1, np.cos(6 * TAU * u)) * np.sin(np.pi * v))[..., None] * np.array([0.0165, 0.0145, 0.0165])

    def paint(points, u, v):
        skin = mix(colour('#c9d483'), colour('#a9ba5a'), 0.5 + clouds(points, 0.012, 1))
        return mix(skin, colour('#e3e7b4'), smooth(0.9, 1, np.cos(6 * TAU * u)) * 0.7)

    return Model([Skin(shape, paint, (12, 8), least=(6, 4))], 0.35)


def citrus(ripe, unripe, green=0.0):
    def shape(u, v):
        d = ball(u, v)
        dimple = 0.0022 * np.exp(-(((1 - v) / 0.08) ** 2))
        return d * (1 + 0.02 * noise(d, 0.8, 6))[..., None] * np.array([0.0365, 0.034, 0.0365]) - stack(0, dimple, 0)

    def paint(points, u, v):
        pores = smooth(0.7, 0.95, 1 - cells(points, 0.0028, 2))
        skin = mix(ripe, unripe, green + 0.5 * clouds(points, 0.035, 4))
        return mix(skin * (1 - 0.22 * pores[..., None]), colour('#8f8a4a'), smooth(0.985, 1, v))

    return lambda: Model([Skin(shape, paint, (18, 11), least=(8, 5)), stub(0.0015, 0.003, (0, 0.0322, 0), shade=colour('#7d8a4a'), share=0.05)], 0.42)


def cabbage():
    radius = 0.078

    def ragged(d):
        return 1 + 0.03 * noise(d, 0.7, 2)

    def shape(u, v):
        d = ball(u, v)
        return d * ragged(d)[..., None] * np.array([1, 0.88, 1]) * radius

    def paint(points, u, v):
        base = mix(colour('#a9c67a'), colour('#cfdea6'), 0.5 + clouds(points, 0.05, 3))
        ribs = np.abs((u * 5 + 0.25 * np.sin(v * 7)) % 1 - 0.5) * 2
        side = smooth(0.9, 1, np.cos(TAU * (v * 9 + np.abs(ribs - 0.5) * 3)))
        return mix(mix(base, colour('#e4ecc8'), side * 0.45), colour('#eef2da'), smooth(0.12, 0.02, ribs) * 0.8)

    def wrapper(u, v):
        """A leaf that lies against the head, and lets go of it at its edge."""
        off = 1.0 - 2 * u
        up = np.pi * (0.08 + 0.7 * v)
        angle = 1.15 * off * np.sin(np.pi * np.clip(0.18 + 0.75 * v, 0, 1)) ** 0.6
        d = stack(np.sin(up) * np.sin(angle), -np.cos(up), np.sin(up) * np.cos(angle))
        edge = np.maximum(np.abs(off), v) ** 6
        loose = 1.025 + 0.1 * edge * (1 + 0.8 * noise(stack(off * 3, v * 5, 0), 0.6, 8))
        return d * (ragged(d) * loose)[..., None] * np.array([-1, 0.88, 1]) * radius * np.array([-1, 1, 1])

    around = [place(turn=(0, TAU * i / 4 + 0.3, 0), scale=1 + 0.012 * i) for i in range(4)]
    stump = stub(0.016, 0.014, (0, -radius * 0.93, 0), shade=colour('#dfe3bf'), share=0.08)
    return Model([Skin(shape, paint, (20, 13), least=(8, 5)), Skin(wrapper, veins(colour('#8db35c'), colour('#e2ebc4'), 8), (10, 9), around, 1.0, least=(4, 4)), stump], 0.5)


def cauliflower():
    def shape(u, v):
        up = np.pi * (0.36 + 0.64 * v)
        d = stack(np.sin(up) * np.sin(TAU * u), -np.cos(up), np.sin(up) * np.cos(TAU * u))
        florets = 1 - cells(d, 0.42, 5)
        crumbs = 1 - cells(d, 0.13, 6)
        return d * (0.92 + 0.17 * florets + 0.045 * crumbs)[..., None] * np.array([0.072, 0.056, 0.072])

    def paint(points, u, v):
        d = points / np.array([0.072, 0.056, 0.072])
        d = d / np.linalg.norm(d, axis=-1, keepdims=True)
        deep = smooth(0.35, 1.0, cells(d, 0.42, 5)) * 0.55 + smooth(0.55, 1.0, cells(d, 0.13, 6)) * 0.35
        return mix(colour('#f6f0dc') * (1 + 0.05 * noise(points, 0.003)[..., None]), colour('#b9a873'), deep)

    outer = [place((0.028 * np.sin(a), -0.05, 0.028 * np.cos(a)), (-0.42 - 0.1 * np.sin(3 * a), a, 0)) for a in np.arange(7) * TAU / 7]
    inner = [place((0.04 * np.sin(a), -0.038, 0.04 * np.cos(a)), (-0.75, a, 0), 0.7) for a in np.arange(6) * TAU / 6 + 0.4]

    def green(u, v):
        # Broad and rounded, and curled up around the head.
        flat = leaf(0.1, 0.085, cup=0.45, wave=0.01, point=1.25, seed=4)(u, v)
        curl = 1.1 * v
        return stack(flat[..., 0], flat[..., 1] + 0.09 * (1 - np.cos(curl)), 0.09 * np.sin(curl))

    stump = stub(0.03, 0.021, (0, -0.062, 0), shade=colour('#d5dcae'), share=0.1)
    return Model([Skin(shape, paint, (40, 22), share=1.6, least=(12, 7)), Skin(green, veins(colour('#5f8a3f'), colour('#cfdcae'), 7, 0.9), (6, 8), outer + inner, 1, least=(2, 3)), stump], 0.7)


def coconut():
    def shape(u, v):
        d = ball(u, v)
        fibres = 0.02 * noise(stack(np.sin(TAU * u) * 9, v * 1.2, np.cos(TAU * u) * 9), 0.6, 3)
        return d * (1 + fibres + 0.03 * np.cos(3 * TAU * u) * np.sin(np.pi * v))[..., None] * np.array([0.052, 0.058, 0.052])

    def paint(points, u, v):
        strands = clouds(stack(np.sin(TAU * u) * 16, v * 1.6, np.cos(TAU * u) * 16), 0.5, 3)
        skin = mix(colour('#6b4a2b'), colour('#3f2918'), 0.5 + strands)
        return mix(skin, colour('#a4825a'), smooth(0.35, 0.8, strands) * 0.8)

    def tuft(v):
        return stack(0.004 * v, 0.035 * v, 0)

    around = [place((0.012 * np.sin(a), 0.05, 0.012 * np.cos(a)), (0.5 * np.cos(a), 0, -0.5 * np.sin(a)), 0.8 + 0.3 * np.sin(4 * a)) for a in np.arange(9) * TAU / 9]
    hair = Skin(tube(tuft, lambda u, v: 0.007 * (1 - v) + 0.0002), plain(colour('#8a6a42'), 0.3, 0.002), (5, 3), around, 0.15, least=(3, 1))
    return Model([Skin(shape, paint, (20, 13), least=(8, 5)), hair], 0.95)


def watermelon():
    def shape(u, v):
        return ball(u, v)[..., [0, 2, 1]] * np.array([-0.082, 0.08, 0.094])

    def paint(points, u, v):
        wobble = 0.5 * noise(points, 0.018, 2) + 0.22 * noise(points, 0.007, 5)
        stripes = smooth(-0.1, 0.35, np.cos(11 * TAU * u + 2.2 * wobble) + 0.4 * wobble)
        return mix(mix(colour('#8fb062'), colour('#6f9a4c'), 0.5 + wobble), colour('#1f4a23'), stripes)

    return Model([Skin(shape, paint, (24, 16), least=(10, 7)), stub(0.012, 0.003, (0, 0, -0.092), (-1.4, 0, 0), share=0.05)], 0.35)


# Long ones, which lie from back to front.


def chilli():
    def line(v):
        return stack(0.012 * v**2, 0.004 * np.sin(3 * v), (v - 0.45) * 0.085)

    def paint(points, u, v):
        return mix(colour('#3f7a1f'), colour('#6da336'), 0.45 + 0.6 * clouds(points, 0.02, 2) + 0.2 * np.cos(TAU * u))

    body = Skin(tube(line, lambda u, v: 0.0056 * rounded(v, 0.06, 0) * (1 - v) ** 0.55 * (1 + 0.06 * np.cos(3 * TAU * u))), paint, (8, 9), least=(4, 3))
    cap = Skin(tube(lambda v: stack(0, 0, -0.0395 + 0.006 * v), lambda u, v: 0.0061 * rounded(v, 0.5, 0)), plain(colour('#7ba244')), (8, 2), share=0.1, least=(4, 1))
    stalk = stub(0.024, 0.0014, (0, 0, -0.037), (-1.5, 0, 0), colour('#7fa04a'), bend=0.006)
    return Model([body, cap, stalk], 0.25)


def okra():
    def line(v):
        return stack(0.005 * v**2, 0, (v - 0.45) * 0.098)

    def radius(u, v):
        return 0.0088 * np.interp(v, [0, 0.06, 0.25, 0.8, 1], [0.8, 0.95, 1, 0.45, 0.03]) * (1 + 0.075 * np.cos(5 * TAU * u))

    def paint(points, u, v):
        ridge = smooth(0.5, 1, np.cos(5 * TAU * u))
        return mix(mix(colour('#5d8a32'), colour('#4a7527'), 0.5 + clouds(points, 0.01, 2)), colour('#9dbb63'), ridge * 0.6)

    cap = Skin(tube(lambda v: stack(0, 0, -0.054 + 0.012 * v), lambda u, v: 0.004 + 0.0058 * smooth(0, 0.8, v)), plain(colour('#7f9d4a')), (10, 2), share=0.12, least=(5, 1))
    return Model([Skin(tube(line, radius), paint, (15, 7), least=(5, 3)), cap, stub(0.012, 0.0036, (0, 0, -0.053), (-1.57, 0, 0), colour('#8aa757'))], 0.6)


def bean():
    def line(v):
        return stack(0.012 * np.sin(np.pi * v), 0.003 * np.sin(5 * v), (v - 0.5) * 0.13)

    def radius(u, v):
        return 0.0042 * rounded(v, 0.07, 0.12) * (1 + 0.1 * np.sin(v * 9 * TAU) ** 2) * (1 - 0.18 * np.abs(np.sin(TAU * u)))

    return Model([Skin(tube(line, radius), plain(colour('#6f9e3f'), 0.22, 0.012), (6, 14), least=(4, 4)), stub(0.006, 0.0012, (0, 0, -0.064), (-1.57, 0, 0), share=0.08)], 0.5)


def carrot():
    def line(v):
        return stack(0.006 * np.sin(3 * v), 0, (v - 0.42) * 0.19)

    def radius(u, v):
        wide = np.interp(v, [0, 0.03, 0.12, 0.5, 0.85, 0.95, 1], [0.35, 0.85, 1, 0.78, 0.4, 0.14, 0.03])
        return 0.0165 * wide * (1 + 0.02 * noise(stack(0, 0, v * 40), 1.0, 2))

    def paint(points, u, v):
        skin = mix(colour('#e2682a'), colour('#c94a1c'), 0.5 + clouds(points, np.array([0.03, 0.03, 0.05]), 1))
        lines = smooth(0.55, 0.9, noise(stack(u * 5, 0, v * 90), 1.0, 7))
        return mix(mix(skin, colour('#8e3a17'), lines * 0.5), colour('#7a6a35'), smooth(0.035, 0.0, v))

    tops = [stub(0.018, 0.0028, (0.004 * np.sin(a), 0.004 * np.cos(a), -0.079), (-1.45 + 0.1 * np.sin(a), 0.1 * np.cos(a), 0), colour('#7c9a45'), share=0.06) for a in (0.5, 2.6, 4.7)]
    return Model([Skin(tube(line, radius), paint, (14, 14), least=(6, 5)), *tops], 0.55)


def cucumber():
    def line(v):
        return stack(0.014 * np.sin(np.pi * v), 0, (v - 0.5) * 0.185)

    def radius(u, v):
        return 0.0205 * rounded(v, 0.16, 0.14) * (1 + 0.025 * np.cos(3 * TAU * u))

    def paint(points, u, v):
        skin = mix(colour('#2f6428'), colour('#4c8535'), 0.4 + 0.7 * clouds(points, 0.02, 4))
        streaks = smooth(0.4, 0.95, noise(stack(np.sin(TAU * u) * 5, np.cos(TAU * u) * 5, v * 1.5), 0.5, 1)) * smooth(0.2, 0.75, v)
        warts = smooth(0.75, 0.95, 1 - cells(points, 0.009, 3))
        return mix(mix(skin, colour('#a9c26c'), streaks * 0.7), colour('#8fb05c'), warts * 0.5)

    return Model([Skin(tube(line, radius), paint, (16, 12), least=(7, 5)), stub(0.008, 0.0035, (0, 0, -0.09), (-1.57, 0, 0), share=0.05)], 0.4)


def bottle_gourd():
    def line(v):
        return stack(0.012 * np.sin(2.6 * v), 0, (v - 0.5) * 0.31)

    def radius(u, v):
        return 0.043 * np.interp(v, [0, 0.02, 0.1, 0.4, 0.75, 0.92, 0.98, 1], [0.15, 0.38, 0.6, 0.72, 1, 0.92, 0.5, 0.05])

    def soft(u, v):
        return (radius(u, v) + radius(u, np.clip(v - 0.03, 0, 1)) + radius(u, np.clip(v + 0.03, 0, 1))) / 3 * rounded(v, 0.03, 0.05)

    def paint(points, u, v):
        skin = mix(colour('#a8c96f'), colour('#8bb457'), 0.5 + clouds(points, 0.06, 2))
        return mix(skin, colour('#d3e3a9'), smooth(0.25, 0.7, clouds(points, 0.009, 6)) * 0.6)

    return Model([Skin(tube(line, soft), paint, (18, 16), least=(8, 6)), stub(0.035, 0.0055, (0, 0, -0.15), (-1.45, 0, 0), colour('#8aa85a'), bend=0.006, share=0.08)], 0.4)


def brinjal(length, thick, skin_dark, skin_light):
    def line(v):
        return stack(0.05 * length * np.sin(np.pi * v), 0, (v - 0.5) * length)

    def radius(u, v):
        return thick * np.interp(v, [0, 0.12, 0.35, 0.65, 0.88, 1], [0.5, 0.68, 0.88, 1, 0.8, 0.3]) * rounded(v, 0.04, 0.16) * (1 + 0.012 * np.cos(4 * TAU * u))

    def paint(points, u, v):
        return mix(skin_dark, skin_light, 0.3 + 0.7 * clouds(points, thick, 5))

    cap = [place((0, 0, -0.5 * length), (0.1 * np.sin(2 * i), 0, TAU * i / 5)) for i in range(5)]

    def lobe(u, v):
        flat = leaf(length * 0.34, thick * 1.05, point=0.75)(u, v)
        lift = thick * (0.32 + 0.66 * smooth(0, 0.75, v))
        return stack(flat[..., 0], lift - 0.35 * flat[..., 0] ** 2 / thick, flat[..., 2])

    green = Skin(lobe, veins(colour('#6d8a3c'), colour('#93aa5c'), 4, 0.4), (4, 5), cap, 0.2, least=(2, 2))
    stalk = stub(length * 0.2, thick * 0.17, (0, 0, -0.49 * length), (-1.45, 0, 0), colour('#748f42'), bend=0.004, share=0.08)
    return lambda: Model([Skin(tube(line, radius), paint, (18, 12), least=(8, 5)), green, stalk], 0.17)


def radish():
    def line(v):
        return stack(0.01 * np.sin(4 * v), 0, (v - 0.45) * 0.27)

    def radius(u, v):
        wide = np.interp(v, [0, 0.04, 0.2, 0.55, 0.85, 0.95, 1], [0.5, 0.9, 1, 0.85, 0.35, 0.1, 0.03])
        return 0.0185 * wide * (1 + 0.03 * noise(stack(0, 0, v * 25), 1.0, 5)) * rounded(v, 0.03, 0)

    def paint(points, u, v):
        skin = mix(colour('#f3f0e6'), colour('#dcd6c3'), 0.4 + clouds(points, 0.02, 3))
        lines = smooth(0.6, 0.95, noise(stack(u * 5, 0, v * 70), 1.0, 4))
        return mix(mix(skin, colour('#b3a68c'), lines * 0.5), colour('#a9c07a'), smooth(0.09, 0.0, v) * 0.8)

    tops = [stub(0.045, 0.0036, (0.006 * np.sin(a), 0.006 * np.cos(a), -0.119), (-1.5 + 0.14 * np.cos(a), 0.14 * np.sin(a), 0), colour('#8fb04f'), share=0.05) for a in (0.2, 1.4, 2.7, 3.9, 5.2)]
    return Model([Skin(tube(line, radius), paint, (14, 13), least=(6, 5)), *tops], 0.45)


def papaya():
    def line(v):
        return stack(0, 0, (v - 0.5) * 0.23)

    def radius(u, v):
        wide = np.interp(v, [0, 0.05, 0.3, 0.6, 0.85, 1], [0.35, 0.55, 0.82, 1, 0.8, 0.25])
        return 0.055 * wide * rounded(v, 0.05, 0.12) * (1 + 0.025 * np.cos(5 * TAU * u))

    def paint(points, u, v):
        ripe = 0.35 + 0.9 * v + 0.5 * clouds(points, 0.07, 3)
        skin = mix(colour('#7f9a3a'), colour('#e7a32c'), smooth(0.5, 1.15, ripe))
        return mix(skin, colour('#6e7a35'), smooth(0.7, 0.95, 1 - cells(points, 0.009, 8)) * 0.3)

    return Model([Skin(tube(line, radius), paint, (18, 13), least=(8, 5)), stub(0.01, 0.007, (0, 0, -0.112), (-1.57, 0, 0), colour('#7c8a48'), share=0.06)], 0.4)


def corn():
    def line(v):
        return stack(0.008 * np.sin(3 * v), 0, (v - 0.5) * 0.23)

    def radius(u, v):
        wide = np.interp(v, [0, 0.05, 0.3, 0.7, 0.92, 1], [0.45, 0.7, 1, 0.92, 0.5, 0.2])
        return 0.027 * wide * (1 + 0.025 * np.cos(9 * TAU * u + 6 * v) + 0.05 * smooth(0.5, 1, np.cos(3 * TAU * u)))

    def paint(points, u, v):
        fibres = np.cos(34 * TAU * u) * 0.25 + noise(stack(np.sin(TAU * u) * 6, np.cos(TAU * u) * 6, v * 1.5), 0.6, 2)
        return mix(mix(colour('#8fb556'), colour('#c3d590'), 0.4 + 0.5 * fibres), colour('#b7a469'), smooth(0.9, 1, v) * 0.6)

    husk = [place((0, 0, -0.1), (0.06, 0, TAU * i / 3 + 0.5)) for i in range(3)]

    def outer(u, v):
        flat = leaf(0.2, 0.05, point=0.8)(u, v)
        return stack(flat[..., 0], 0.028 * smooth(0, 0.35, v + 0.1) - 14 * flat[..., 0] ** 2 + 0.012 * v**4, flat[..., 2])

    silk = [place((0, 0, 0.108), (0.35 * np.sin(5 * a), 0.35 * np.cos(4 * a), a), 0.8 + 0.3 * np.sin(a)) for a in np.arange(10)]
    thread = Skin(tube(lambda v: stack(0.006 * v**2, 0, 0.035 * v), lambda u, v: 0.0011 * (1 - 0.8 * v)), plain(colour('#7a4a26'), 0.3, 0.004), (3, 3), silk, 0.1, least=(3, 1))
    leaves = Skin(outer, veins(colour('#83aa4c'), colour('#b9d083'), 1, 0.5), (4, 7), husk, 0.4, least=(2, 3))
    return Model([Skin(tube(line, radius), paint, (18, 11), least=(8, 4)), leaves, thread, stub(0.02, 0.011, (0, 0, -0.112), (-1.57, 0, 0), colour('#b9c98a'), share=0.08)], 0.65)


def bananas():
    def line(v):
        bend = 1.25 * (v - 0.5)
        return stack(0, 0.11 * (1 - np.cos(bend)) * 1.6, 0.145 * np.sin(bend))

    def radius(u, v):
        wide = np.interp(v, [0, 0.1, 0.17, 0.35, 0.7, 0.9, 0.96, 1], [0.38, 0.38, 0.6, 0.95, 1, 0.62, 0.32, 0.26])
        return 0.0175 * wide * (1 + 0.06 * np.cos(5 * TAU * u))

    def paint(points, u, v):
        skin = mix(colour('#ecc433'), colour('#dcae22'), 0.5 + clouds(points, 0.03, 3))
        skin = mix(skin, colour('#9aa53a'), smooth(0.24, 0.05, v) * 0.7)
        ridge = smooth(0.965, 1, np.cos(5 * TAU * u)) * smooth(0.1, 0.3, v)
        freckles = smooth(0.8, 0.95, 1 - cells(points, 0.006, 9)) * smooth(-0.1, 0.4, noise(points, 0.03, 5))
        skin = mix(mix(skin, colour('#a9822a'), ridge * 0.6), colour('#6e4a1c'), freckles * 0.65)
        return mix(skin, colour('#2c2318'), smooth(0.955, 0.975, v))

    # Two rows of fingers fan out from one crown.
    row = lambda count, up, tilt: [place((0.024 * (i - (count - 1) / 2), up, 0.004 * (i % 2)), (tilt, 0.16 * (i - (count - 1) / 2), 0)) for i in range(count)]
    crown = Skin(lambda u, v: ball(u, v) * np.array([0.05, 0.015, 0.02]) + np.array([0, 0.045, -0.082]), plain(colour('#7d7a35'), 0.3, 0.01), (10, 6), share=0.12, least=(5, 3))
    return Model([Skin(tube(line, radius), paint, (10, 12), row(4, 0, 0) + row(3, 0.03, 0.1), least=(5, 5)), crown], 0.45)


# Bunches and bags.


def _filled(width, height, length, z):
    """Half the width and half the height of a bag, at `z` along it."""
    full = np.clip(1 - np.abs(2 * z / length) ** 3.2, 0, 1) ** 0.55
    return width / 2 * (0.86 + 0.14 * full), height / 2 * full, full


def bag(width, height, length, seed=0):
    """Clear film around something: a pillow with folds in it."""

    def shape(u, v):
        around, z = TAU * u, (v - 0.5) * length
        flat = np.abs(np.cos(around)) ** 0.7 * np.sign(np.cos(around))
        side = np.abs(np.sin(around)) ** 0.7 * np.sign(np.sin(around))
        wide, tall, full = _filled(width, height, length, z)
        middle = stack(side * wide, flat * tall, z)
        folds = 0.006 * noise(middle, np.array([0.05, 0.05, 0.03]), seed) + 0.003 * noise(middle, 0.018, seed + 1)
        return middle + stack(0, folds * (0.3 + full) * np.sign(flat), 0)

    return Skin(shape, None, (24, 16), kind='film', least=(10, 6))


def pressed_into(width, height, length):
    """Moves whatever would stick out of a bag inwards, as its film does. Leaves that lie on each other still do."""

    def within(value, limit):
        share = value / np.maximum(0.93 * limit, 1e-4)
        return value / (1 + share**4) ** 0.25

    def press(points):
        z = within(points[..., 2], length / 2)
        wide, tall, _ = _filled(width, height, length, z)
        x = within(points[..., 0], wide)
        return stack(x, within(points[..., 1], tall * (1 - np.abs(x / wide) ** (2 / 0.7)) ** 0.35), z)

    return press


def bunch(leaf_skin, stalk_shade, stalks, leaves, seed, size=(0.172, 0.05, 0.3), stalk=0.0016):
    """Stalks that lie together from the front, with leaves at the back. `leaves` is how many each stalk has."""
    random = np.random.default_rng(seed)
    wide, tall, long = size
    stems, blades = [], []
    for i in range(stalks):
        side, up = random.uniform(-1, 1), random.uniform(-1, 1)
        root = np.array([side * wide * 0.13, up * tall * 0.2, long * 0.46])
        tip = np.array([side * wide * 0.36 + random.normal(0, 0.008), up * tall * 0.3, -long * random.uniform(0.02, 0.36)])
        along = tip - root
        yaw, pitch = np.arctan2(along[0], along[2]), -np.arcsin(along[1] / np.linalg.norm(along))
        stems.append(place(root, (pitch, yaw, 0), 1) @ np.diag([1, 1, np.linalg.norm(along), 1]))
        for j in range(leaves):
            share = 1 if j == 0 else random.uniform(0.42, 1)
            at = root + along * share
            at[1] = np.clip(at[1] + random.normal(0, tall * 0.16), -tall * 0.38, tall * 0.38)
            turn = (random.normal(0, 0.35), yaw + (random.normal(0, 0.4) if j == 0 else random.choice([-1, 1]) * random.uniform(0.4, 1.3)), random.normal(0, 0.7))
            blades.append(place(at, turn, random.uniform(0.7, 1.15)))
    # The best model is a bundle of round stalks, and simpler ones have flat sides.
    lines = Skin(tube(lambda v: stack(0, 0, v), lambda u, v: stalk * (1.3 - 0.5 * v)), plain(stalk_shade, 0.2, 0.01), (5, 1), stems, 0.2, least=(3, 1))
    shape, paint, grid = leaf_skin
    film = (wide, tall, long * 1.12)
    return Model([Skin(shape, paint, grid, blades, 1, least=(2, 2)), lines, bag(*film, seed)], 0.6, pressed_into(*film))


def spinach():
    blade = leaf(0.095, 0.056, bend=0.1, cup=0.3, wave=0.008, point=0.72, seed=2)
    return bunch((blade, veins(colour('#3a7228'), colour('#7da552'), 6), (4, 5)), colour('#8db560'), 38, 1, 11, stalk=0.0022)


def coriander():
    def fan(u, v):
        flat = leaf(0.03, 0.036, bend=0.15, cup=0.4, wave=0.006, point=1.5, seed=1)(u, v)
        # Cut into lobes at the wide end.
        return flat * stack(1, 1, 1 - 0.28 * v * (0.5 + 0.5 * np.cos(3 * TAU * u)))

    return bunch((fan, veins(colour('#47842b'), colour('#7dac4b'), 3, 0.4), (4, 2)), colour('#7fae4a'), 32, 9, 12)


def mint():
    blade = leaf(0.042, 0.029, bend=0.05, cup=0.35, wave=0.004, point=0.8, seed=3)
    return bunch((blade, veins(colour('#356f33'), colour('#6c9c58'), 7, 0.6), (2, 4)), colour('#6d6a45'), 22, 9, 13)


def fenugreek():
    blade = leaf(0.028, 0.022, bend=0.05, cup=0.3, point=1.1, seed=4)
    return bunch((blade, veins(colour('#4f8a36'), colour('#86b25d'), 4, 0.3), (2, 3)), colour('#8fb768'), 34, 9, 14)


def curry_leaves():
    blade = leaf(0.042, 0.016, bend=0.06, cup=0.3, point=0.72, seed=5)
    return bunch((blade, veins(colour('#24541f'), colour('#54823c'), 6, 0.4), (2, 4)), colour('#5a6d35'), 18, 12, 15)


def spring_onions():
    random = np.random.default_rng(16)
    stalks = [
        place((random.uniform(-0.05, 0.05), random.uniform(-0.012, 0.02), random.normal(0, 0.012)), (random.normal(0, 0.035), random.normal(0, 0.09), random.uniform(-0.6, 0.6)), random.uniform(0.88, 1.06))
        for _ in range(16)
    ]

    def line(v):
        return stack(0.02 * v**2, -0.015 * v**3, (0.5 - v) * 0.36)

    def radius(u, v):
        return np.interp(v, [0, 0.02, 0.05, 0.1, 0.3, 0.8, 1], [0.001, 0.0065, 0.0085, 0.0052, 0.0045, 0.0034, 0.0008])

    def paint(points, u, v):
        white = mix(colour('#f1eee3'), colour('#c9a9b8'), smooth(0.05, 0.01, v) * 0.6)
        green = mix(colour('#4d8a35'), colour('#2f6a2a'), 0.5 + clouds(points, 0.03, 2))
        return mix(mix(white, colour('#a9c97c'), smooth(0.12, 0.24, v)), green, smooth(0.2, 0.42, v))

    blade = Skin(tube(line, radius), paint, (6, 9), stalks, least=(3, 4))
    band = Skin(tube(straight(0.012), lambda u, v: 0.02 + 0.026 * np.abs(np.sin(TAU * u))), plain(colour('#c23a2b'), 0.1), (16, 1), [place((0.004, 0.0, 0.06))], 0.06, least=(8, 1))
    return Model([blade, band], 0.45)


def together(things):
    """The surfaces of several vegetables as one model, from pairs of a model and the places to put it."""
    skins = []
    for model, places in things:
        for skin in model.skins:
            skin.places = [turn @ own for turn in places for own in skin.places]
            # Many small ones, seen through film or a net, need less detail.
            skin.grid = tuple(max(3, round(count * 0.75)) for count in skin.grid)
            skins.append(skin)
    return Model(skins, things[0][0].roughness)


def netted(inside, spots, radius, stretch, seed, size=1):
    """Several vegetables in a net that is pulled tight around them and tied at the back."""
    spots = np.array(spots)
    random = np.random.default_rng(seed)
    turns = [place(spot, tuple(random.uniform(0, TAU, 3)), size * random.uniform(0.94, 1.04)) for spot in spots]

    def net(u, v):
        d = ball(u, v)[..., [0, 2, 1]] * np.array([-1, 1, 1])
        reach = np.zeros(d.shape[:-1])
        for spot in spots:
            along = d @ spot
            inside_ball = radius**2 - (spot @ spot) + along**2
            reach = np.maximum(reach, np.where(inside_ball > 0, along + np.sqrt(np.maximum(inside_ball, 0)), along))
        flat = d * np.maximum(reach, 0.3 * radius)[..., None] * stretch
        # Gathered into a tail behind the vegetables.
        tail = smooth(0.12, 0.0, v)
        gathered = stack(flat[..., 0] * (1 - 0.8 * tail), flat[..., 1] * (1 - 0.8 * tail), flat[..., 2] - 0.045 * tail)
        return gathered

    model = together([(inside(), turns)])
    model.skins.append(Skin(net, None, (32, 24), kind='net', least=(14, 10)))
    return model


def potato_net():
    layer = [(-0.05, -0.026, -0.038), (0.0, -0.028, -0.043), (0.05, -0.026, -0.037), (-0.048, -0.026, 0.028), (0.003, -0.028, 0.025), (0.051, -0.026, 0.03)]
    return netted(potato, layer + [(-0.026, 0.018, -0.008), (0.028, 0.019, -0.01), (0.0, 0.017, 0.036)], 0.0355, 1.03, 5)


def sweet_lime_net():
    low = [(0, -0.03, 0.042), (0.037, -0.03, -0.021), (-0.037, -0.03, -0.021)]
    return netted(citrus(colour('#c9b43a'), colour('#8ea23c'), 0.35), low + [(x, -y, -z) for x, y, z in low], 0.0365, 1.03, 21)


def lemon_net():
    low = [(-0.021, -0.012, -0.022), (0.021, -0.012, -0.021), (-0.022, -0.012, 0.021), (0.021, -0.012, 0.022), (0.001, -0.012, 0.055), (0, -0.011, -0.056)]
    return netted(citrus(colour('#a9b53a'), colour('#5f8f2c'), 0.35), low + [(0, 0.018, 0.018), (0.001, 0.018, -0.02)], 0.0205, 1.04, 22, 0.55)


def garlic_net():
    return netted(garlic, [(-0.027, -0.01, -0.027), (0.027, -0.01, -0.026), (-0.027, -0.01, 0.027), (0.027, -0.01, 0.028), (0, 0.022, 0)], 0.028, 1.03, 23)


def tomato_bag():
    random = np.random.default_rng(24)
    turns = [place((x, random.normal(0, 0.001), z), (random.normal(0, 0.5), random.uniform(0, TAU), random.normal(0, 0.5))) for x in (-0.032, 0.031) for z in (-0.062, 0.001, 0.063)]
    model = together([(tomato(), turns)])
    model.skins.append(bag(0.15, 0.068, 0.29, 25))
    return model


def capsicum_bag():
    kinds = [('#c51d12', '#8a0f0c', -0.08), ('#efb512', '#cf8a0c', 0.001), ('#3c7a22', '#1f4f17', 0.081)]
    model = together([(capsicum(colour(flesh), colour(dark))(), [place((0, 0, z), (1.35, 0.3 * number, 0.2))]) for number, (flesh, dark, z) in enumerate(kinds)])
    model.skins.append(bag(0.112, 0.094, 0.34, 26))
    return model


VEGETABLES = {
    'potato': potato,
    'tomato': tomato,
    'capsicum-green': capsicum(colour('#3c7a22'), colour('#1f4f17')),
    'capsicum-red': capsicum(colour('#c51d12'), colour('#8a0f0c')),
    'capsicum-yellow': capsicum(colour('#efb512'), colour('#cf8a0c')),
    'garlic': garlic,
    'beetroot': beetroot,
    'amla': amla,
    'orange': citrus(colour('#ee8412'), colour('#dd6b0a')),
    'sweet-lime': citrus(colour('#c9b43a'), colour('#8ea23c'), 0.35),
    'cabbage': cabbage,
    'cauliflower': cauliflower,
    'coconut': coconut,
    'watermelon': watermelon,
    'chilli': chilli,
    'okra': okra,
    'beans': bean,
    'carrot': carrot,
    'cucumber': cucumber,
    'bottle-gourd': bottle_gourd,
    'brinjal': brinjal(0.085, 0.026, colour('#2a1030'), colour('#4b1c50')),
    'brinjal-large': brinjal(0.19, 0.05, colour('#1d0c22'), colour('#38153d')),
    'radish': radish,
    'papaya': papaya,
    'corn': corn,
    'bananas': bananas,
    'spinach': spinach,
    'coriander': coriander,
    'mint': mint,
    'fenugreek': fenugreek,
    'curry-leaves': curry_leaves,
    'spring-onions': spring_onions,
    'potato-net': potato_net,
    'sweet-lime-net': sweet_lime_net,
    'lemon-net': lemon_net,
    'garlic-net': garlic_net,
    'tomato-bag': tomato_bag,
    'capsicum-bag': capsicum_bag,
}
