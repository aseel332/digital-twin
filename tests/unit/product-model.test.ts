import { type BufferGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { caseGrid, packOf, printedProduct, PRODUCTS } from '../../src/products/catalogue.ts';
import { graspsFor } from '../../src/products/handling.ts';
import { printLayout } from '../../src/products/print-layout.ts';
import { createCaseModel, createPackModel, FIRST_PLAIN, PARTS, partsOf, type HardShape } from '../../src/world/product-model.ts';

// Packets, fruit and vegetables have simulated models, which piles.test.ts and produce.test.ts cover.
const hard = PRODUCTS.filter((product) => !['packet', 'produce'].includes(packOf(product).shape));
const SHAPES: HardShape[] = ['box', 'bottle', 'can', 'spray', 'jar', 'tub', 'water-jar'];
const cases = hard.filter(({ holds }) => holds);
const models = [
  ...SHAPES.map((shape) => ({ name: shape as string, model: createPackModel(shape, 32) })),
  ...cases.map((product) => ({ name: product.id, model: createCaseModel(caseGrid(product), 16) })),
];
const FRONT = PARTS.indexOf('front');

/** The corners of a model that belong to one part. */
function cornersOf(model: BufferGeometry, part: number): number[] {
  const { part: parts } = model.attributes;
  return Array.from({ length: parts!.count }, (_, i) => i).filter((i) => parts!.getX(i) === part);
}

describe.each(models)('model of $name', ({ name, model }) => {
  it('is one metre in every direction and stands on the floor', () => {
    model.computeBoundingBox();
    const { min, max } = model.boundingBox!;
    for (const [side, end] of [[min.x, -0.5], [max.x, 0.5], [min.z, -0.5], [max.z, 0.5], [min.y, 0], [max.y, 1]] as const) {
      expect(side).toBeCloseTo(end, 3);
    }
  });

  it('faces outwards everywhere, so no side is invisible', () => {
    const { position, normal } = model.attributes;
    const corners = model.index!;
    const inwards: number[] = [];
    for (let i = 0; i < corners.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(position!, corners.getX(i + j)));
      const outwards = b!.sub(a!).cross(c!.sub(a!));
      // Triangles at the centre of a lid have no area.
      if (outwards.length() < 1e-9) continue;
      if (outwards.dot(new Vector3().fromBufferAttribute(normal!, corners.getX(i))) <= 0) inwards.push(i);
    }
    expect(inwards).toEqual([]);
  });

  it('shows the print the right way round, with its middle at the front', () => {
    const { position, uv, normal } = model.attributes;
    const front = cornersOf(model, FRONT).filter((i) => normal!.getZ(i) > 0.9);
    const most = (score: (i: number) => number): number => front.reduce((best, i) => (score(i) > score(best) ? i : best));
    // The print starts at the top, so lower means further down the print.
    const [top, bottom] = [most((i) => position!.getY(i)), most((i) => -position!.getY(i))];
    expect(uv!.getY(top)).toBeCloseTo(0);
    expect(uv!.getY(bottom)).toBeCloseTo(1);
    if (cases.some(({ id }) => id === name)) return;
    const [left, right] = [most((i) => -position!.getX(i)), most((i) => position!.getX(i))];
    expect(uv!.getX(right)).toBeGreaterThan(uv!.getX(left));
    expect((uv!.getX(left) + uv!.getX(right)) / 2).toBeCloseTo(0.5);
  });

  it('only has parts that the table of products knows', () => {
    const { part } = model.attributes;
    for (let i = 0; i < part!.count; i++) expect(PARTS[part!.getX(i)]).toBeDefined();
  });
});

describe('createCaseModel', () => {
  it('has all bottles of the case, side by side', () => {
    const bottle = createPackModel('bottle', 16);
    for (const product of cases) {
      const model = createCaseModel(caseGrid(product), 16);
      expect(model.attributes.position!.count).toBe(product.holds!.count * bottle.attributes.position!.count);
      // Every bottle has its own cap. Their middles are as far apart as the bottles are wide.
      const { position } = model.attributes;
      const middles = new Set(
        cornersOf(model, PARTS.indexOf('cap'))
          .filter((i) => position!.getY(i) === 1)
          .map((i) => [position!.getX(i) * product.size.width, position!.getZ(i) * product.size.depth])
          .map(([x, z]) => [x! / printedProduct(product).size.width, z! / printedProduct(product).size.depth])
          .map(([x, z]) => `${Math.round(x! + caseGrid(product).across / 2 - 0.5)} ${Math.round(z! + caseGrid(product).deep / 2 - 0.5)}`),
      );
      expect(middles.size, product.id).toBe(product.holds!.count);
    }
  });
});

describe('partsOf', () => {
  it('has four numbers from 0 to 1 for every part', () => {
    for (const product of hard) {
      const values = partsOf(product);
      expect(values, product.id).toHaveLength(PARTS.length * 4);
      expect(Math.min(...values), product.id).toBeGreaterThanOrEqual(0);
      expect(Math.max(...values), product.id).toBeLessThanOrEqual(1);
    }
  });

  it('starts with the place of each panel on the print', () => {
    const at = (id: string, part: (typeof PARTS)[number]): number[] => {
      const start = PARTS.indexOf(part) * 4;
      return partsOf(PRODUCTS.find((each) => each.id === id)!).slice(start, start + 4);
    };
    const box = printLayout(PRODUCTS.find(({ id }) => id === 'corn-flakes')!);
    const jar = printLayout(PRODUCTS.find(({ id }) => id === 'forest-honey')!);
    if (box.kind !== 'box' || jar.kind !== 'round') throw new Error('Wrong kind of print');
    expect(at('corn-flakes', 'side')).toEqual([box.side.x, box.side.y, box.side.width, box.side.height]);
    expect(at('forest-honey', 'front')).toEqual([jar.wrap.x, jar.wrap.y, jar.wrap.width, jar.wrap.height]);
    expect(PARTS.slice(0, FIRST_PLAIN)).toEqual(['front', 'side', 'top']);
    // Glass is smoother than plastic.
    expect(at('forest-honey', 'body')[3]).toBeLessThan(at('water-1l', 'body')[3]!);
    // Cases show the bottles inside.
    expect(at('water-1l-case', 'body')).toEqual(at('water-1l', 'body'));
  });

  it('refuses soft packets, which have simulated models', () => {
    expect(() => partsOf(PRODUCTS.find(({ id }) => id === 'toor-dal')!)).toThrow('toor-dal');
  });
});

describe('graspsFor', () => {
  it('puts every finger and suction cup on the surface of the model', () => {
    /** How far the surface is from a point inside, seen from outside. */
    const surface = (mesh: Mesh, { x, y, up }: { x: number; y: number; up: number }, outwards: Vector3): number => {
      const from = new Vector3(x, up, y).addScaledVector(outwards, 1);
      return 1 - new Raycaster(from, outwards.clone().negate()).intersectObject(mesh)[0]!.distance;
    };
    const [right, above, front] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];

    for (const product of hard) {
      const { shape } = packOf(product);
      const { width, height, depth } = product.size;
      // The film around a case is as flat as a box.
      const mesh = new Mesh(createPackModel(shape === 'case' ? 'box' : (shape as HardShape), 32), new MeshBasicMaterial());
      mesh.scale.set(width, height, depth);
      mesh.updateMatrixWorld();
      const grasps = graspsFor(product);
      expect(grasps.length, product.id).toBeGreaterThan(0);
      for (const { way, on, point, opening = 0 } of grasps) {
        const name = `${product.id}: ${way} ${on}`;
        if (on === 'top') expect(surface(mesh, point, above), name).toBeCloseTo(0, 3);
        else if (on === 'front') expect(surface(mesh, point, front), name).toBeCloseTo(0, 3);
        else expect(surface(mesh, point, on === 'front and back' ? front : right), name).toBeCloseTo(opening / 2, 3);
      }
    }
  });
});
