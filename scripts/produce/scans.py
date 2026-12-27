"""Real fruit and vegetables that were scanned by Poly Haven, made simple enough for a store full of them."""

from dataclasses import dataclass
from pathlib import Path

import bmesh
import bpy
import numpy as np

from surfaces import SHEET, Mesh, colour, mix, normals_of


@dataclass
class Scan:
    #: The folder of the scan, as listed in scans.json.
    source: str
    #: Its length from end to end, in metres.
    length: float
    roughness: float
    #: Triangles in the best model.
    triangles: int = 640
    #: Which way it is turned before anything else, so that long ones lie from back to front.
    lying: bool = False
    #: Changes the colours of the scan, for Indian varieties.
    recolour: object = None


def tinted(shade, strength):
    """Moves the colours towards `shade`, and keeps the marks on the skin."""

    def change(sheet):
        light = sheet.mean(axis=-1, keepdims=True)
        light = light / max(np.median(light[light > 0.08]), 1e-6)
        return mix(sheet, colour(shade) * light, np.full(sheet.shape[:-1], strength))

    return change


SCANS = {
    'onion': Scan('yellow_onion', 0.062, 0.45, recolour=tinted('#b0616a', 0.75)),
    'lemon': Scan('food_lime_01', 0.046, 0.38, recolour=tinted('#c3bc3f', 0.7)),
    'ginger': Scan('food_ginger_01', 0.125, 0.8, 620, lying=True),
    'sweet-potato': Scan('sweet_potato', 0.135, 0.8, lying=True, recolour=tinted('#9c5350', 0.55)),
    'apple': Scan('food_apple_01', 0.074, 0.28),
    'pomegranate': Scan('food_pomegranate_01', 0.082, 0.42),
    'kiwi': Scan('food_kiwi_01', 0.062, 0.9),
    'avocado': Scan('food_avocado_01', 0.1, 0.55, lying=True),
}


def load(scan, folder, shares):
    """The scan as one mesh for each share of its triangles, and its texture."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(next(Path(folder, scan.source).glob('*.gltf'))))
    added = set(bpy.data.objects) - before
    (body,) = (thing for thing in added if thing.type == 'MESH')
    image = next(node.image for node in body.data.materials[0].node_tree.nodes if node.type == 'TEX_IMAGE' and 'diff' in node.image.name)

    _join_edges(body.data)
    meshes = [_simplified(body, scan, round(scan.triangles * share)) for share in shares]
    sheet = _spread(_pixels(image), _painted(body.data))
    for thing in added:
        bpy.data.objects.remove(thing)
    return meshes, scan.recolour(sheet) if scan.recolour else sheet


def _join_edges(data):
    """Scans are cut open where their texture has an edge. Simpler models would show gaps there."""
    whole = bmesh.new()
    whole.from_mesh(data)
    bmesh.ops.remove_doubles(whole, verts=whole.verts, dist=1e-5)
    whole.to_mesh(data)
    whole.free()


def _simplified(body, scan, triangles):
    body.data.calc_loop_triangles()
    simpler = body.modifiers.new('simpler', 'DECIMATE')
    simpler.ratio = triangles / len(body.data.loop_triangles)
    simpler.use_collapse_triangulate = True
    data = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    data.calc_loop_triangles()

    # A point with two places on the texture becomes two points.
    corners = np.zeros(len(data.loops), dtype=np.int32)
    data.loops.foreach_get('vertex_index', corners)
    uv = np.zeros(len(data.loops) * 2, dtype=np.float32)
    data.uv_layers[0].data.foreach_get('uv', uv)
    points = np.zeros(len(data.vertices) * 3, dtype=np.float32)
    data.vertices.foreach_get('co', points)
    loops = np.zeros(len(data.loop_triangles) * 3, dtype=np.int32)
    data.loop_triangles.foreach_get('loops', loops)
    both = np.column_stack([corners, np.round(uv.reshape(-1, 2) * 4096)]).astype(np.int64)
    _, first, new = np.unique(both, axis=0, return_index=True, return_inverse=True)

    # Blender's z is up, and its y points to the back.
    x, y, z = points.reshape(-1, 3).astype(float).T
    turned = np.stack([x, -y, z] if scan.lying else [x, z, -y], axis=-1)
    if scan.lying:
        turned[:, 0] *= -1
    turned -= (turned.min(axis=0) + turned.max(axis=0)) / 2
    turned *= scan.length / np.ptp(turned, axis=0).max()

    places = uv.reshape(-1, 2)[first].astype(float)
    # Textures start at the top in the app, and at the bottom here.
    places[:, 1] = 1 - places[:, 1]
    kept, faces = turned[corners[first]], new.ravel()[loops].reshape(-1, 3)
    body.modifiers.remove(simpler)
    return Mesh(kept, normals_of(kept, faces), places, faces)


def _painted(data):
    """Which pixels of the texture lie inside a triangle of the scan."""
    data.calc_loop_triangles()
    loops = np.zeros(len(data.loop_triangles) * 3, dtype=np.int32)
    data.loop_triangles.foreach_get('loops', loops)
    uv = np.zeros(len(data.loops) * 2, dtype=np.float32)
    data.uv_layers[0].data.foreach_get('uv', uv)
    corners = uv.reshape(-1, 2)[loops].reshape(-1, 3, 2) * np.array([SHEET, -SHEET]) + np.array([0, SHEET])
    inside = np.zeros((SHEET, SHEET), dtype=bool)
    for a, b, c in corners:
        low, high = np.floor(np.minimum(np.minimum(a, b), c)).astype(int), np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
        x, y = np.meshgrid(np.arange(low[0], high[0] + 1), np.arange(low[1], high[1] + 1))
        sides = [(q[0] - p[0]) * (y + 0.5 - p[1]) - (q[1] - p[1]) * (x + 0.5 - p[0]) for p, q in ((a, b), (b, c), (c, a))]
        hit = np.all(np.array(sides) >= 0, axis=0) | np.all(np.array(sides) <= 0, axis=0)
        inside[np.clip(y[hit], 0, SHEET - 1), np.clip(x[hit], 0, SHEET - 1)] = True
    # The outermost pixels already have some of the background in them.
    return inside & np.roll(inside, 1, 0) & np.roll(inside, -1, 0) & np.roll(inside, 1, 1) & np.roll(inside, -1, 1)


def _spread(sheet, painted):
    """Fills the empty parts of a texture with the colours next to them, because simpler models reach a little further."""
    sheet, filled = sheet * painted[..., None], painted.astype(float)
    while filled.min() == 0:
        shifts = [(1, 0), (-1, 0), (1, 1), (-1, 1)]
        count = sum(np.roll(filled, *shift) for shift in shifts)
        total = sum(np.roll(sheet * filled[..., None], *shift) for shift in shifts)
        new = (filled == 0) & (count > 0)
        sheet[new] = total[new] / count[new][:, None]
        filled[new] = 1
    return sheet


def _pixels(image):
    image.scale(SHEET, SHEET)
    pixels = np.zeros(SHEET * SHEET * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(SHEET, SHEET, 4)[::-1, :, :3].astype(float)
