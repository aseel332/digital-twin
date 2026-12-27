"""Random patterns that are smooth in space, so they have no seams on a closed surface."""

import numpy as np


def _hash(cells, seed):
    """A random number from 0 to 1 for each whole-numbered place."""
    x, y, z = (cells[..., axis].astype(np.int64) for axis in range(3))
    n = (x * 374761393 + y * 668265263 + z * 1274126177 + seed * 974634777) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1103515245) & 0xFFFFFFFF
    n = ((n ^ (n >> 16)) * 2246822519) & 0xFFFFFFFF
    return (n ^ (n >> 15)) / 0xFFFFFFFF


def noise(points, size, seed=0):
    """Smooth hills and valleys from -1 to 1, about `size` apart. `size` can differ per axis."""
    scaled = points / size
    cell = np.floor(scaled)
    inside = scaled - cell
    blend = inside * inside * inside * (inside * (inside * 6 - 15) + 10)
    total = np.zeros(points.shape[:-1])
    for corner in np.ndindex(2, 2, 2):
        weight = np.prod(np.where(corner, blend, 1 - blend), axis=-1)
        total += weight * _hash(cell + corner, seed)
    return 2 * total - 1


def clouds(points, size, seed=0, octaves=4):
    """Noise with finer and finer noise on top, from -1 to 1."""
    total, strength, sizes = 0, 0, np.asarray(size, dtype=float)
    for octave in range(octaves):
        total = total + noise(points, sizes / 2**octave, seed + 31 * octave) / 2**octave
        strength += 1 / 2**octave
    return total / strength


def cells(points, size, seed=0):
    """Distance to the middle of the nearest of many random cells: 0 in the middle, about 1 at the edge."""
    scaled = points / size
    base = np.floor(scaled)
    nearest = np.full(points.shape[:-1], np.inf)
    for offset in np.ndindex(3, 3, 3):
        cell = base + np.array(offset) - 1
        middle = cell + np.stack([_hash(cell, seed + axis) for axis in range(3)], axis=-1)
        nearest = np.minimum(nearest, np.linalg.norm(scaled - middle, axis=-1))
    return np.clip(nearest / 0.9, 0, 1)
