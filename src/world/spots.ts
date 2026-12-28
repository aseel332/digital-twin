import { Box3, type Frustum, Vector3 } from 'three/webgpu';
import { containerParts, wallBlocks } from '../layout/blocks.ts';
import type { Equipment } from '../layout/equipment.ts';
import type { OpenScene } from '../layout/open-scene.ts';
import { STACK_HEIGHT } from '../layout/pallets.ts';
import { bayOf, rackSurfaces } from '../layout/racks.ts';
import { distanceTo, isHidden, screensFrom, type Screen, type Spot } from '../layout/sight.ts';
import type { Layout, Position, Size } from '../layout/types.ts';
import { sortOf } from '../parcels/parcels.ts';
import { productById } from '../products/catalogue.ts';
import { isUnit, type Item } from '../products/stock.ts';

/** Room for whatever hangs over the edges of loose things, such as the flaps of a carton. */
const OVERHANG = 0.2;

/** All the places where items are kept, and which of them can be seen. */
export class Spots {
  private readonly spots: Spot[];
  private readonly boxes: Box3[];
  private readonly numbers: Map<string, number>;
  private readonly screens: Screen[];

  constructor(open: OpenScene, layout: Layout) {
    const isPallet = ({ id }: Equipment): boolean => open.pallets.some((pallet) => pallet.id === id);
    const loose = open.equipment.filter((item) => item.place === undefined && !isPallet(item));
    this.spots = [
      ...open.racks.map(({ id, box, facing, rack }) => ({ id, box, ...(!rack.open && { facing }) })),
      // Open on all sides, unlike the racks.
      ...open.pallets.map(({ id, box }) => ({ id, box: { ...box, height: box.height + STACK_HEIGHT } })),
      ...loose.map(aroundLoose),
      ...open.sacks.map(({ id, place, sort }) => around(id, place, productById(sortOf(sort).product!).size)),
    ];
    this.boxes = this.spots.map(
      ({ box: { x, y, up, width, depth, height } }) =>
        new Box3(new Vector3(x, up, y), new Vector3(x + width, up + height, y + depth)),
    );
    this.numbers = new Map(this.spots.map(({ id }, number) => [id, number]));
    const walls = open.building ? layout.walls.flatMap((wall) => wallBlocks(wall, layout.size.height)) : [];
    const trucks = open.trucks.flatMap(({ box, inside }) => containerParts(box, inside));
    this.screens = screensFrom([...walls, ...rackSurfaces(open.racks), ...trucks]);
  }

  /** The number of the spot that an item belongs to. */
  numberOf = (item: Item): number => {
    const place = isUnit(item) ? item.location : (item.place ?? item.id);
    const number = this.numbers.get(bayOf(place) ?? place);
    if (number === undefined) throw new Error(`"${item.id}" is not at any known spot`);
    return number;
  };

  /** How far away each spot is, or infinitely far if it can't be seen. */
  distancesFrom(eye: Position, view?: Frustum): Float32Array {
    return Float32Array.from(this.spots, (spot, number) =>
      (view && !view.intersectsBox(this.boxes[number]!)) || isHidden(spot, eye, this.screens)
        ? Infinity
        : distanceTo(spot, eye),
    );
  }
}

function aroundLoose({ id, x, y, up, size, rotation }: Equipment): Spot {
  if (rotation) return around(id, { x, y, up }, size);
  // However it is turned, it stays within this distance of its middle.
  const reach = Math.hypot(size.width, size.depth) / 2 + OVERHANG;
  return { id, box: { x: x - reach, y: y - reach, up, width: 2 * reach, depth: 2 * reach, height: size.height } };
}

/** Room for something that can lie on any side. Its base is around `place`. */
function around(id: string, { x, y, up }: Position, { width, depth, height }: Size): Spot {
  const reach = Math.hypot(width, depth, height);
  return { id, box: { x: x - reach, y: y - reach, up: up - reach, width: 2 * reach, depth: 2 * reach, height: 2 * reach } };
}
