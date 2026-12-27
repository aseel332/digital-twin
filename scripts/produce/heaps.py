"""Drops vegetables into bins and onto shelves, and lets them come to rest under their own weight.

Everything is ten times larger here than in the store, with ten times the
gravity. The physics engine keeps small things apart badly otherwise.
"""

from dataclasses import dataclass
from itertools import combinations, count, islice
from math import pi

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

LARGER = 10
#: Frames per second, and how many seconds the vegetables get to come to rest.
RATE, SECONDS = 60, 8
WALL = 0.05
#: How well things grip, and how quickly they stop moving and turning. Vegetables have soft spots
#: that they rest on, which this engine doesn't know, so on open shelves they get more of everything.
GRIP = {'bin': (0.55, 0.12, 0.45), 'shelf': (0.95, 0.6, 0.97)}
#: Things that are this close touch each other, in metres.
TOUCHING = 0.0012
#: How far from sideways a thing is pushed by what it lies on, at least. Otherwise they only stand next to each other.
LEANING = 0.1
#: Directions all around, about 4 degrees apart.
_STEPS = (np.arange(3000) + 0.5) / 3000
_AROUND, _UP = np.pi * (1 + 5**0.5) * 3000 * _STEPS, 1 - 2 * _STEPS
DIRECTIONS = np.stack([np.cos(_AROUND) * np.sqrt(1 - _UP**2), np.sin(_AROUND) * np.sqrt(1 - _UP**2), _UP], axis=-1)


@dataclass
class Space:
    """Where a heap lies. The front is open above `lip`, and on shelves so are all sides."""

    width: float
    depth: float
    #: Of the walls at the back and sides. Shelves have none.
    height: float = 0
    lip: float = 0


@dataclass
class Heap:
    count: int
    #: 'any' way up, 'long' for things that lie next to each other, or 'flat' for bags and bunches.
    lie: str = 'any'
    #: On shelves: how many stand next to and behind each other in the lowest layer. Long things
    #: are stacked like logs, with one less next to each other in every layer.
    rows: tuple = (1, 1)
    #: Whether everything still stands the right way up, more or less.
    upright: bool = False


def settle(points, plan, space, seed):
    """Where each piece comes to rest: its place, rotation, size, and the numbers of the pieces it lies on.

    Pieces that others lie on come first, so any number can be left off the end.
    """
    random = np.random.default_rng(seed)
    scene = _empty_scene()
    _box(scene, (0, 0, -WALL / 2), (3, 3, WALL), 0.8)
    # On shelves these walls only keep things out of the next place. They are too slippery to lean on.
    tall, front = (2 * space.height, space.lip) if space.height else (1, 1)
    slippery = 0 if not space.height else 0.55
    for side in (-1, 1):
        _box(scene, (side * (space.width + WALL) / 2, 0, tall / 2), (WALL, space.depth + 2 * WALL, tall), slippery)
    _box(scene, (0, (space.depth + WALL) / 2, tall / 2), (space.width + 2 * WALL, WALL, tall), slippery)
    _box(scene, (0, -(space.depth + WALL) / 2, front / 2), (space.width + 2 * WALL, WALL, front), slippery)

    grip = GRIP['bin' if space.height else 'shelf']
    pieces = [_piece(scene, points, grip, *start) for start in _starts(points, plan, space, random)]
    scene.frame_end = RATE * SECONDS
    scene.rigidbody_world.point_cache.frame_end = scene.frame_end
    before = None
    for frame in range(1, scene.frame_end + 1):
        if frame == scene.frame_end:
            before = [piece.matrix_world.copy() for piece in pieces]
        scene.frame_set(frame)
    after = [piece.matrix_world.copy() for piece in pieces]
    slowest = max((a.translation - b.translation).length for a, b in zip(after, before)) * RATE / LARGER
    if slowest > 0.05:
        raise RuntimeError(f'A piece still moves at {slowest:.3f} m/s')
    return _described(points, [(matrix, piece['size']) for matrix, piece in zip(after, pieces)], space)


def _starts(points, plan, space, random):
    """Positions high enough for nothing to touch, rotations and sizes."""
    x, y, z = np.ptp(points, axis=0)
    starts = []
    if space.height:
        # Layer by layer. Long things all point to the front, more or less.
        reach = max(x, y) * 1.12 if plan.lie == 'long' else max(x, y, z) * 1.08
        ahead = z * 1.05 if plan.lie == 'long' else reach
        across, deep = max(1, int(space.width / reach)), max(1, int(space.depth / ahead))
        free = ((space.width - across * reach) / 2, (space.depth - deep * ahead) / 2)
        # Bins are filled towards the back, where their sides are high.
        places = ((column, row, layer) for layer in count() for row in range(deep if layer < 2 else (deep + 1) // 2) for column in range(across))
        for column, row, layer in islice(places, plan.count):
            starts.append((
                ((column + 0.5) * reach - space.width / 2 + free[0] + random.uniform(-0.3, 0.3) * free[0],
                 space.depth / 2 - (row + 0.5) * ahead - free[1] * (1 + random.uniform(-0.6, 0.6)),
                 (layer + 0.6) * reach),
                _turn(plan, random), random.uniform(0.86, 1.1),
            ))
        return starts
    columns, rows = plan.rows
    logs = plan.lie == 'long'
    tall, apart = (max(x, y), max(x, y) * 1.05) if logs else (y, space.width / columns)
    places = ((column, row, layer, columns - layer * logs) for layer in count() for row in range(rows) for column in range(columns - layer * logs))
    for column, row, layer, across in islice(places, plan.count):
        size = random.uniform(0.92, 1.04)
        starts.append((
            ((column - (across - 1) / 2) * apart + random.normal(0, 0.001 if logs else 0.003),
             -((row - (rows - 1) / 2) * space.depth / rows) + random.normal(0, 0.003),
             tall * (0.52 + 1.12 * layer) + 0.002),
            _turn(plan, random, 0.03 if logs else 0.12), size,
        ))
    return starts


def _turn(plan, random, askew=0.12):
    if plan.lie == 'long':
        return Quaternion((0, 0, 1), random.choice([0, pi]) + random.normal(0, askew)) @ Quaternion((0, 1, 0), random.uniform(0, 2 * pi))
    if plan.lie == 'flat':
        return Quaternion((0, 0, 1), random.normal(0, 0.09)) @ Quaternion((0, 1, 0), random.normal(0, 0.02))
    if plan.upright:
        return Quaternion((0, 0, 1), random.uniform(0, 2 * pi)) @ Quaternion((1, 0, 0), random.normal(0, 0.12))
    turn = Quaternion(random.normal(size=4))
    return turn.normalized()


def _described(points, settled, space):
    points = _blender(points)
    # Without dents, because that is how the physics engine sees them.
    outline = _hull(points)
    kept = []
    for matrix, size in settled:
        place, turn, _ = matrix.decompose()
        middle = place / LARGER
        own = np.array([tuple(turn @ (Vector(point) * size) + middle) for point in points])
        # Whatever fell out of the bin or off the shelf is gone.
        if own[:, 0].min() < -space.width / 2 - 0.004 or own[:, 0].max() > space.width / 2 + 0.004:
            continue
        if own[:, 1].min() < -space.depth / 2 - 0.004 or own[:, 1].max() > space.depth / 2 + 0.004 or own[:, 2].min() < -0.004:
            continue
        kept.append((middle, turn, size, own, np.array([tuple(turn @ (Vector(point) * size) + middle) for point in outline])))
    below = [set() for _ in kept]
    for one, other in combinations(range(len(kept)), 2):
        gap, way = _apart(kept[one][4], kept[other][4])
        if gap < TOUCHING and abs(way[2]) > LEANING:
            lower, higher = (one, other) if way[2] > 0 else (other, one)
            below[higher].add(lower)

    order = _from_below(below, [piece[0].z for piece in kept])
    numbers = {piece: number for number, piece in enumerate(order)}
    pieces = []
    for number, piece in enumerate(order):
        middle, turn, size, own, _ = kept[piece]
        pieces.append({
            # Three.js has y up and z to the front.
            'place': [middle.x, middle.z, -middle.y],
            'rotation': [turn.x, turn.z, -turn.y, turn.w],
            'size': size,
            'on': sorted(numbers[lower] for lower in below[piece] if numbers[lower] < number),
            'low': float(own[:, 2].min()),
            'top': float(own[:, 2].max()),
        })
    return pieces


def _apart(one, other):
    """How far apart two shapes without dents are, and the direction from the first to the second. Below zero they overlap."""
    if ((one.min(axis=0) - other.max(axis=0) > TOUCHING) | (other.min(axis=0) - one.max(axis=0) > TOUCHING)).any():
        return np.inf, None
    ways = DIRECTIONS
    for closer in (0.08, 0.02, 0.005, 0):
        gaps = (other @ ways.T).min(axis=0) - (one @ ways.T).max(axis=0)
        gap, best = gaps.max(), ways[gaps.argmax()]
        # Then looks around the best direction, more and more closely.
        ways = np.concatenate([[best], best + DIRECTIONS[::10] * closer])
        ways /= np.linalg.norm(ways, axis=1, keepdims=True)
    return gap, best


def _from_below(below, heights):
    """All pieces in an order where each comes after everything it lies on. Of a few that lie on each other in a ring, the lowest is first."""
    left, order = set(range(len(below))), []
    while left:
        ready = [piece for piece in left if not below[piece] & left]
        order.append(min(ready or left, key=lambda piece: heights[piece]))
        left.remove(order[-1])
    return order


def _hull(points):
    """The corners of the tightest shape without dents around some points."""
    shape = bmesh.new()
    for point in points:
        shape.verts.new(point)
    made = bmesh.ops.convex_hull(shape, input=shape.verts)
    inside = {*made['geom_interior'], *made['geom_unused']}
    corners = np.array([tuple(corner.co) for corner in shape.verts if corner not in inside])
    shape.free()
    return corners


def _empty_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = RATE
    scene.gravity = (0, 0, -9.81 * LARGER)
    bpy.ops.rigidbody.world_add()
    scene.rigidbody_world.substeps_per_frame = 16
    scene.rigidbody_world.solver_iterations = 40
    return scene


def _solid(scene, thing, kind, shape):
    scene.collection.objects.link(thing)
    bpy.context.view_layer.objects.active = thing
    bpy.ops.rigidbody.object_add()
    body = thing.rigid_body
    body.type, body.collision_shape = kind, shape
    body.restitution = 0.05
    body.use_margin, body.collision_margin = True, 0.0004 * LARGER
    return body


def _box(scene, middle, size, friction=0.55):
    x, y, z = (np.array(size) * LARGER / 2)
    data = bpy.data.meshes.new('wall')
    data.from_pydata([(i * x, j * y, k * z) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)], [],
                     [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    wall = bpy.data.objects.new('wall', data)
    wall.location = np.array(middle) * LARGER
    _solid(scene, wall, 'PASSIVE', 'BOX').friction = friction


def _piece(scene, points, grip, place, turn, size):
    data = bpy.data.meshes.new('piece')
    data.from_pydata((_blender(points) * size * LARGER).tolist(), [], [])
    piece = bpy.data.objects.new('piece', data)
    piece.matrix_world = Matrix.Translation(Vector(place) * LARGER) @ turn.to_matrix().to_4x4()
    piece['size'] = float(size)
    solid = _solid(scene, piece, 'ACTIVE', 'CONVEX_HULL')
    solid.mass = 0.1
    solid.friction, solid.linear_damping, solid.angular_damping = grip
    return piece


def _blender(points):
    return np.stack([points[:, 0], -points[:, 2], points[:, 1]], axis=-1)
