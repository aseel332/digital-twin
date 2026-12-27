"""Saves raw pixels as a picture, for scripts/produce.ts: blender --background --python sheets.py -- <raw> <width> <height> <picture>"""

import sys

import bpy
import numpy as np

raw, width, height, output = sys.argv[sys.argv.index('--') + 1 :]
width, height = int(width), int(height)
pixels = np.ones((height, width, 4), dtype=np.float32)
# Blender starts at the bottom.
pixels[..., :3] = np.fromfile(raw, dtype=np.uint8).reshape(height, width, 3)[::-1] / 255
image = bpy.data.images.new('sheets', width, height)
image.pixels.foreach_set(pixels.ravel())
image.file_format = 'WEBP'
image.save(filepath=output, quality=82)
