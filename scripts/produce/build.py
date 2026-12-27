"""Makes the models, textures and heaps of some kinds of fruit and vegetables.

Blender runs this for scripts/produce.ts:

    blender --background --python build.py -- <scans> <output> <name> <name> ...
"""

import json
import sys
from dataclasses import replace
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
# Blender ignores the setting for this, and would leave files next to these.
sys.dont_write_bytecode = True

import scans
from heaps import Heap, Space, settle
from surfaces import build, paint
from vegetables import VEGETABLES

#: How detailed each model is, compared with the best one.
DETAIL = (1, 0.55, 0.3)
#: The inside of a blue bin (see data/layout.json), and the free part of a shelf.
BIN = Space(0.322, 0.412, height=0.26, lip=0.1)
SHELF = Space(0.364, 0.42)
#: How many different heaps there are of everything.
HEAPS = 2

PLANS = {
    'onion': (BIN, Heap(64)),
    'potato': (BIN, Heap(66)),
    'tomato': (BIN, Heap(66)),
    'lemon': (BIN, Heap(110)),
    'garlic': (BIN, Heap(76)),
    'ginger': (BIN, Heap(36)),
    'beetroot': (BIN, Heap(38)),
    'amla': (BIN, Heap(120)),
    'capsicum-green': (BIN, Heap(32)),
    'capsicum-red': (BIN, Heap(32)),
    'capsicum-yellow': (BIN, Heap(32)),
    'apple': (BIN, Heap(42)),
    'pomegranate': (BIN, Heap(32)),
    'orange': (BIN, Heap(44)),
    'sweet-lime': (BIN, Heap(44)),
    'kiwi': (BIN, Heap(66)),
    'avocado': (BIN, Heap(30)),
    'chilli': (BIN, Heap(120, 'long')),
    'okra': (BIN, Heap(110, 'long')),
    'beans': (BIN, Heap(120, 'long')),
    'brinjal': (BIN, Heap(46)),
    'carrot': (SHELF, Heap(26, 'long', (8, 1))),
    'cucumber': (SHELF, Heap(24, 'long', (6, 2))),
    'sweet-potato': (SHELF, Heap(14, 'long', (4, 2))),
    'brinjal-large': (SHELF, Heap(5, 'long', (3, 1))),
    'radish': (SHELF, Heap(18, 'long', (7, 1))),
    'corn': (SHELF, Heap(9, 'long', (4, 1))),
    'bottle-gourd': (SHELF, Heap(3, 'flat', (3, 1))),
    'papaya': (SHELF, Heap(3, 'flat', (3, 1))),
    'cabbage': (SHELF, Heap(4, rows=(2, 2), upright=True)),
    'cauliflower': (SHELF, Heap(4, rows=(2, 2), upright=True)),
    'coconut': (SHELF, Heap(6, rows=(3, 2), upright=True)),
    'watermelon': (SHELF, Heap(4, 'flat', (2, 2))),
    'bananas': (SHELF, Heap(4, 'flat', (2, 2))),
    'potato-net': (SHELF, Heap(4, 'flat', (2, 2))),
    'sweet-lime-net': (SHELF, Heap(4, 'flat', (2, 2))),
    'lemon-net': (SHELF, Heap(6, 'flat', (3, 2))),
    'garlic-net': (SHELF, Heap(6, 'flat', (3, 2))),
    'tomato-bag': (SHELF, Heap(4, 'flat', (2, 1))),
    'capsicum-bag': (SHELF, Heap(5, 'flat', (3, 1))),
    'spinach': (SHELF, Heap(4, 'flat', (2, 1))),
    'coriander': (SHELF, Heap(4, 'flat', (2, 1))),
    'mint': (SHELF, Heap(4, 'flat', (2, 1))),
    'fenugreek': (SHELF, Heap(4, 'flat', (2, 1))),
    'curry-leaves': (SHELF, Heap(4, 'flat', (2, 1))),
    'spring-onions': (SHELF, Heap(4, 'flat', (2, 1))),
}


def make(name, scans_folder, output):
    if name in VEGETABLES:
        model = VEGETABLES[name]()
        levels = [build(model, detail) for detail in DETAIL]
        sheet, roughness = paint(model), model.roughness
        cover = next((skin.kind for skin in model.skins if skin.kind != 'solid'), None)
    else:
        scan = scans.SCANS[name]
        meshes, sheet = scans.load(scan, scans_folder, DETAIL)
        levels, roughness, cover = [(mesh, None) for mesh in meshes], scan.roughness, None

    size = np.ptp(np.concatenate([part.points for part in levels[0] if part]), axis=0)
    # Whatever is in a bag or net touches the shelf with its bag or net, and is measured from the middle of that.
    best = [part for part in levels[0] if part][-1].points
    middle = (best.min(axis=0) + best.max(axis=0)) / 2
    levels = [[part and replace(part, points=part.points - middle) for part in level] for level in levels]
    space, plan = PLANS[name]
    heaps = [settle(_touching(levels), plan, space, 100 * number + 7) for number in range(1, HEAPS + 1)]
    for heap in heaps:
        print(f'{name}: {len(heap)} of {plan.count} pieces, {max(piece["top"] for piece in heap):.3f} m high')

    parts = [part for solid, over in levels for part in ([solid] if over is None else [solid, over])]
    _save(output / f'{name}.bin', [array for part in parts for array in (part.points, part.normals, part.uv, part.triangles)])
    np.round(np.clip(sheet, 0, 1) * 255).astype(np.uint8).tofile(output / f'{name}.rgb')
    (output / f'{name}.json').write_text(json.dumps({
        'name': name,
        'cover': cover,
        'roughness': roughness,
        'size': {'width': size[0], 'height': size[1], 'depth': size[2]},
        'meshes': [{'points': len(part.points), 'triangles': len(part.triangles)} for part in parts],
        'kept': 'bin' if space is BIN else 'shelf',
        'heaps': heaps,
    }))


def _touching(levels):
    """The points of a model that can touch other things."""
    if levels[0][1] is None:
        return levels[1][0].points
    # A bag has other folds in simpler models, and none of them may stick through a shelf.
    return np.concatenate([part.points for level in levels for part in level])


def _save(path, arrays):
    with path.open('wb') as file:
        for array in arrays:
            file.write(array.astype('<u4' if array.dtype.kind == 'i' else '<f4').tobytes())


if __name__ == '__main__':
    scans_folder, output, *names = sys.argv[sys.argv.index('--') + 1 :]
    for each in names:
        make(each, Path(scans_folder), Path(output))
