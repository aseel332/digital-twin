"""Curved surfaces with a painted skin, which every vegetable is made of.

Lengths are in metres and directions are those of Three.js: x to the right, y
up and z to the front. A place on a surface is given by `u` and `v`, both from
0 to 1. On round things `u` goes around and `v` goes along.
"""

from dataclasses import dataclass, field
from typing import Callable

import numpy as np

TAU = 2 * np.pi
#: Pixels along each side of a texture.
SHEET = 512
#: Empty pixels around each painted area, so that neighbours don't mix.
BORDER = 4


@dataclass
class Skin:
    """One surface, drawn at one or more places."""

    #: From arrays of u and v to points.
    shape: Callable
    #: From points, u and v to colours. Films and nets have none.
    paint: Callable | None
    #: Squares from side to side (or around) and along, for the best model.
    grid: tuple[int, int]
    #: The surface is repeated for each of these 4 x 4 matrices.
    places: list = field(default_factory=lambda: [np.eye(4)])
    #: How much of the texture it gets, compared with the others.
    share: float = 1
    kind: str = 'solid'
    #: The fewest squares in the simplest model.
    least: tuple[int, int] = (3, 2)


@dataclass
class Model:
    skins: list
    #: From 0 for a mirror to 1 for chalk.
    roughness: float = 0.5
    #: Moves the points of solid skins, once they are in place.
    press: Callable = lambda points: points


@dataclass
class Mesh:
    points: np.ndarray
    normals: np.ndarray
    uv: np.ndarray
    triangles: np.ndarray


def colour(text):
    """'#ff8000' as red, green and blue from 0 to 1."""
    return np.array([int(text[i : i + 2], 16) / 255 for i in (1, 3, 5)])


def mix(a, b, share):
    share = np.clip(share, 0, 1)[..., None]
    return a * (1 - share) + b * share


def smooth(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def stack(x, y, z):
    return np.stack(np.broadcast_arrays(x, y, z), axis=-1).astype(float)


def ball(u, v):
    """Directions to every side: v runs from straight down to straight up."""
    around, up = TAU * u, np.pi * v
    return stack(np.sin(up) * np.sin(around), -np.cos(up), np.sin(up) * np.cos(around))


def tube(line, radius):
    """A shape around a bent line. `line` gives the middle at each v, and `radius` how thick it is at each u and v."""

    def shape(u, v):
        step = 1e-3
        middle = line(v)
        ahead = line(np.minimum(v + step, 1)) - line(np.maximum(v - step, 0))
        ahead /= np.linalg.norm(ahead, axis=-1, keepdims=True)
        reference = np.where(np.abs(ahead[..., 1:2]) < 0.9, np.array([0.0, 1, 0]), np.array([1.0, 0, 0]))
        side = np.cross(ahead, reference)
        side /= np.linalg.norm(side, axis=-1, keepdims=True)
        above = np.cross(side, ahead)
        thick = radius(u, v)[..., None]
        return middle + thick * (side * np.sin(TAU * u)[..., None] + above * np.cos(TAU * u)[..., None])

    return shape


def rounded(v, start=0.08, end=0.08):
    """From 0 to 1 and back, to close the ends of a tube like the end of an egg."""
    first = np.sqrt(np.clip(1 - np.clip(1 - v / start, 0, 1) ** 2, 0, 1)) if start else 1
    last = np.sqrt(np.clip(1 - np.clip(1 - (1 - v) / end, 0, 1) ** 2, 0, 1)) if end else 1
    return first * last


def straight(length, axis=2):
    """A line along an axis, with its middle at the origin."""

    def line(v):
        point = np.zeros(np.shape(v) + (3,))
        point[..., axis] = (np.asarray(v) - 0.5) * length
        return point

    return line


def place(position=(0, 0, 0), turn=(0, 0, 0), scale=1):
    """Turns around z, then x, then y, and then moves. Angles are in radians."""
    (ax, ay, az), matrix = turn, np.eye(4)
    cx, sx, cy, sy, cz, sz = np.cos(ax), np.sin(ax), np.cos(ay), np.sin(ay), np.cos(az), np.sin(az)
    around_x = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    around_y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    around_z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    matrix[:3, :3] = around_y @ around_x @ around_z * scale
    matrix[:3, 3] = position
    return matrix


def moved(points, matrix):
    return points @ matrix[:3, :3].T + matrix[:3, 3]


def build(model, detail):
    """The solid mesh of a model, and its film or net. `detail` is 1 for the best model and less for simpler ones."""
    areas = _areas(model.skins)
    solid, cover = [], []
    for skin, area in zip(model.skins, areas):
        across, along = (max(least, round(count * detail)) for count, least in zip(skin.grid, skin.least))
        u, v = np.meshgrid(np.linspace(0, 1, across + 1), np.linspace(0, 1, along + 1))
        points = skin.shape(u, v)
        uv = stack(u, v, 0)[..., :2] if area is None else _within(area, u, v)
        for matrix in skin.places:
            if skin.kind == 'solid':
                solid.append(_mesh(model.press(moved(points, matrix)), uv))
            else:
                cover.append(_mesh(moved(points, matrix), uv))
    return _joined(solid), _joined(cover) if cover else None


def paint(model):
    """The texture of a model: red, green and blue for each pixel, from the top down."""
    sheet = np.full((SHEET, SHEET, 3), 0.5)
    for skin, area in zip(model.skins, _areas(model.skins)):
        if area is None:
            continue
        top, height = area
        rows = np.arange(top, top + height)
        u, v = np.meshgrid(np.linspace(0, 1, SHEET - 2 * BORDER), np.linspace(0, 1, height - 2 * BORDER))
        painted = np.clip(skin.paint(skin.shape(u, v), u, v), 0, 1)
        sheet[rows] = np.pad(painted, ((BORDER, BORDER), (BORDER, BORDER), (0, 0)), mode='edge')
    return sheet


def _areas(skins):
    """The rows of the texture that each skin gets: where they start, and how many there are."""
    total = sum(skin.share for skin in skins if skin.paint)
    areas, start = [], 0
    for skin in skins:
        if not skin.paint:
            areas.append(None)
            continue
        height = max(4 * BORDER, int(SHEET * skin.share / total))
        height = min(height, SHEET - start)
        areas.append((start, height))
        start += height
    return areas


def _within(area, u, v):
    top, height = area
    across = (BORDER + 0.5 + u * (SHEET - 2 * BORDER - 1)) / SHEET
    down = (top + BORDER + 0.5 + v * (height - 2 * BORDER - 1)) / SHEET
    return np.stack([across, down], axis=-1)


def _mesh(points, uv):
    rows, columns = points.shape[:2]
    corner = np.arange(rows * columns).reshape(rows, columns)
    a, b, c, d = (part.ravel() for part in (corner[:-1, :-1], corner[:-1, 1:], corner[1:, 1:], corner[1:, :-1]))
    # Anticlockwise as seen from outside.
    triangles = np.concatenate([np.stack([a, b, c], -1), np.stack([a, c, d], -1)])
    flat = points.reshape(-1, 3)
    corners = flat[triangles]
    area = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=-1)
    triangles = triangles[area > 1e-12]
    return Mesh(flat, normals_of(flat, triangles), uv.reshape(-1, 2), triangles)


def normals_of(points, triangles):
    """Smooth directions. Points at the same place count as one, so there is no seam where a skin meets itself."""
    corners = points[triangles]
    faces = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    _, same = np.unique(np.round(points, 6), axis=0, return_inverse=True)
    same = same.ravel()
    total = np.zeros((same.max() + 1, 3))
    for corner in range(3):
        np.add.at(total, same[triangles[:, corner]], faces)
    normals = total[same]
    return normals / np.maximum(np.linalg.norm(normals, axis=-1, keepdims=True), 1e-20)


def _joined(meshes):
    counts = np.cumsum([0] + [len(mesh.points) for mesh in meshes])
    return Mesh(
        *(np.concatenate([getattr(mesh, part) for mesh in meshes]) for part in ('points', 'normals', 'uv')),
        np.concatenate([mesh.triangles + first for mesh, first in zip(meshes, counts)]),
    )
