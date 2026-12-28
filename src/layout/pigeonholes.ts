import { frontOf } from './front.ts';
import type { ShelfLocation } from './racks.ts';
import type { StoreNode } from './tree.ts';
import type { Box, Facing, PigeonholeDesign } from './types.ts';

/** A rack that packers fill from its front and riders empty from its back. */
export interface PigeonholeRack {
  id: string;
  box: Box;
  facing: Facing;
  design: PigeonholeDesign;
}

/** One numbered place for a packed order. */
export interface Pigeonhole {
  /** Such as P-047. */
  code: string;
  number: number;
  /** Counted from the top row and from the left, as packers see it. */
  row: number;
  column: number;
  /** The free space for bags. */
  space: Box;
}

export function pigeonholeRacks(nodes: StoreNode[]): PigeonholeRack[] {
  return nodes.flatMap(({ id, box, facing = 'high', pigeonholes: design }) => (design ? [{ id, box, facing, design }] : []));
}

export function pigeonholeCode(number: number): string {
  return `P-${String(number).padStart(3, '0')}`;
}

/** Every pigeonhole in a rack. They are numbered row by row, starting at the top left for packers. */
export function pigeonholesIn({ box, facing, design }: PigeonholeRack): Pigeonhole[] {
  const { columns, rows, foot, divider, shelf } = design;
  const front = frontOf(box, facing);
  const { width, height } = clearSize({ box, facing, design });
  return Array.from({ length: rows * columns }, (_, index) => {
    const [row, column] = [Math.floor(index / columns), index % columns];
    return {
      ...{ code: pigeonholeCode(index + 1), number: index + 1, row, column },
      space: {
        ...front.area(divider + column * (width + divider), 0, width, front.depth),
        ...{ up: box.up + foot + (rows - 1 - row) * (height + shelf), height },
      },
    };
  });
}

const OPPOSITE: Record<Facing, Facing> = { high: 'low', low: 'high', left: 'right', right: 'left' };

/** Every pigeonhole twice: with its label for packers, and with the one for riders. Both are on the edge of the shelf that it stands on. */
export function pigeonholeLocations(racks: PigeonholeRack[]): ShelfLocation[] {
  return racks.flatMap((rack) =>
    pigeonholesIn(rack).flatMap(({ code, space }) =>
      [rack.facing, OPPOSITE[rack.facing]].map((facing): ShelfLocation => {
        const front = frontOf(space, facing);
        return { code, bay: rack.id, facing, space, label: { ...front.at(front.width / 2, 0), up: space.up - rack.design.shelf / 2 } };
      }),
    ),
  );
}

/** The shelves and upright boards of a rack. */
export function pigeonholeBoards({ box, facing, design }: PigeonholeRack): Box[] {
  const { columns, rows, foot, shelf, divider } = design;
  const front = frontOf(box, facing);
  const { width, height } = clearSize({ box, facing, design });
  return [
    ...Array.from({ length: columns + 1 }, (_, i): Box => ({
      ...front.area(i * (width + divider), 0, divider, front.depth),
      ...{ up: box.up, height: box.height },
    })),
    // The shelves are cut into pieces that fit between the uprights.
    ...Array.from({ length: columns }, (_, column) => front.area(divider + column * (width + divider), 0, width, front.depth)).flatMap((area) =>
      Array.from({ length: rows + 1 }, (_, row): Box => ({ ...area, up: box.up + foot - shelf + row * (height + shelf), height: shelf })),
    ),
  ];
}

/** How wide and high every pigeonhole in a rack is. */
function clearSize({ box, facing, design: { columns, rows, foot, shelf, divider } }: Omit<PigeonholeRack, 'id'>): { width: number; height: number } {
  return {
    width: (frontOf(box, facing).width - (columns + 1) * divider) / columns,
    height: (box.height - foot - rows * shelf) / rows,
  };
}
