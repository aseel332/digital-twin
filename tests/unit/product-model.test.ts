import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { packOf, PRODUCTS } from '../../src/products/catalogue.ts';
import { graspsFor } from '../../src/products/handling.ts';
import { printLayout } from '../../src/products/print-layout.ts';
import { createProductModel } from '../../src/world/product-model.ts';
import { itemMatrix } from '../../src/world/instances.ts';

// Packets have simulated models, which piles.test.ts covers.
const hard = PRODUCTS.filter((product) => packOf(product).shape !== 'packet');
const models = hard.map((product) => ({ product, model: createProductModel(product, 32) }));

describe('createProductModel', () => {
  it('is exactly as big as the product list says', () => {
    for (const { product, model } of models) {
      model.computeBoundingBox();
      const size = model.boundingBox!.getSize(new Vector3());
      expect(size.x, product.id).toBeCloseTo(product.size.width, 3);
      expect(size.y, product.id).toBeCloseTo(product.size.height, 3);
      expect(size.z, product.id).toBeCloseTo(product.size.depth, 3);
      expect(model.boundingBox!.min.y, product.id).toBeCloseTo(0);
    }
  });

  it('faces outwards everywhere, so no side is invisible', () => {
    const [a, b, c, middle] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    for (const { product, model } of models) {
      const { position, normal } = model.attributes;
      const corners = model.index!;
      for (let i = 0; i < corners.count; i += 3) {
        const [first, second, third] = [corners.getX(i), corners.getX(i + 1), corners.getX(i + 2)];
        a.fromBufferAttribute(position!, first);
        b.fromBufferAttribute(position!, second);
        c.fromBufferAttribute(position!, third);
        const outwards = b.clone().sub(a).cross(c.clone().sub(a));
        // Triangles at the centre of a lid have no area.
        if (outwards.length() < 1e-10) continue;
        middle.fromBufferAttribute(normal!, first);
        expect(outwards.normalize().dot(middle), product.id).toBeGreaterThan(0);
      }
    }
  });

  it('puts the middle of the label at the front', () => {
    for (const { product, model } of models.filter((each) => packOf(each.product).shape !== 'box')) {
      const { position, uv, finish } = model.attributes;
      const front = Array.from({ length: position!.count }, (_, i) => i).filter(
        (i) => finish!.getX(i) === 1 && Math.abs(position!.getX(i)) < 1e-6 && position!.getZ(i) > product.size.width * 0.3,
      );
      expect(front.length, product.id).toBeGreaterThan(0);
      const layout = printLayout(product);
      const middle = layout.kind === 'round' ? layout.wrap.x + layout.wrap.width / 2 : 0;
      expect(uv!.getX(front[0]!), product.id).toBeCloseTo(middle);
    }
  });

  it('prints letters the right way round', () => {
    for (const { product, model } of models) {
      const { position, uv, finish, normal } = model.attributes;
      const front = Array.from({ length: position!.count }, (_, i) => i).filter(
        (i) => finish!.getX(i) === 1 && normal!.getZ(i) > 0.9,
      );
      const most = (score: (i: number) => number): number => front.reduce((best, i) => (score(i) > score(best) ? i : best));
      const [left, right] = [most((i) => -position!.getX(i)), most((i) => position!.getX(i))];
      const [top, bottom] = [most((i) => position!.getY(i)), most((i) => -position!.getY(i))];
      expect(uv!.getX(right), product.id).toBeGreaterThan(uv!.getX(left));
      // The print starts at the top, so lower means further down the print.
      expect(uv!.getY(bottom), product.id).toBeGreaterThan(uv!.getY(top));
    }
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

    for (const { product, model } of models) {
      const mesh = new Mesh(model, new MeshBasicMaterial());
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

describe('unitMatrix', () => {
  it('moves a unit to its place and turns its front', () => {
    const unit = { id: 'L0/1', product: PRODUCTS[0]!, location: 'L0', x: 2, y: 3, up: 1, turn: Math.PI / 2, on: [] };
    // Turned a quarter, the front looks towards higher x.
    const front = new Vector3(0, 0, 1).applyMatrix4(itemMatrix(unit));
    expect(front.x).toBeCloseTo(3);
    expect(front.y).toBeCloseTo(1);
    expect(front.z).toBeCloseTo(3);
  });
});
