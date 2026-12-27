import { readFileSync } from 'node:fs';
import { Box3, type BufferGeometry, Mesh, MeshBasicMaterial, Quaternion, Raycaster, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import data from '../../data/heaps.json' with { type: 'json' };
import { stockLocations, trayAt } from '../../src/layout/equipment.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { heapsOf, packOf, PRODUCTS, sheetNumberOf } from '../../src/products/catalogue.ts';
import { balanceOn, graspsFor, graspsOn, handsNeeded } from '../../src/products/handling.ts';
import { readPiece, SHEET_COLUMNS, SHEET_PIXELS, writePiece, type HeapList } from '../../src/products/heaps.ts';
import { stockShelves, type Unit } from '../../src/products/stock.ts';
import { readModels } from '../../src/world/model-file.ts';

// Checks what `npm run produce` made, as it is saved in the repository.

const file = readFileSync('public/models/produce.glb');
const models = await readModels(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const heaps = data as unknown as HeapList;
const LEVELS = [0, 1, 2];

const produce = PRODUCTS.filter((product) => packOf(product).shape === 'produce');
const product = (id: string) => produce.find((each) => each.id === id)!;
/** Fruit and vegetables that are not in a bag or net. */
const bare = produce.filter((each) => !heapsOf(each).cover);

const locations = stockLocations(openScene(layout)!, layout);
const locationOf = new Map(locations.map((location) => [location.code, location]));
const stores = [1, 2, 3].map((seed) => stockShelves(produce, locations, seed));

function pointsOf(model: BufferGeometry): Vector3[] {
  const { position } = model.attributes;
  return Array.from({ length: position!.count }, (_, i) => new Vector3().fromBufferAttribute(position!, i));
}

/** The space that a piece takes up on its shelf, as x, up and y. */
function spaceOf({ product, x, y, up, rotation, piece }: Unit): Box3 {
  const { cover } = heapsOf(product);
  const outside = models.get(`${product.id}/2${cover ? `/${cover}` : ''}`)!;
  const turn = new Quaternion(rotation!.x, rotation!.up, rotation!.y, rotation!.w);
  const middle = new Vector3(x, up, y);
  return new Box3().setFromPoints(pointsOf(outside).map((point) => point.multiplyScalar(piece!.scale).applyQuaternion(turn).add(middle)));
}

describe('heaps.json and produce.glb', () => {
  it('has heaps for every kind in the product list, of the same size', () => {
    expect(Object.keys(heaps).toSorted()).toEqual(produce.map(({ id }) => id).toSorted());
    for (const each of produce) {
      expect(each.size, each.id).toEqual(heapsOf(each).size);
      expect(heapsOf(each).heaps.length, each.id).toBeGreaterThan(1);
    }
  });

  it('has models of every kind and what it is packed in, simpler ones for further away', () => {
    const names = produce.flatMap((each) => {
      const { cover } = heapsOf(each);
      return LEVELS.flatMap((level) => [`${each.id}/${level}`, ...(cover ? [`${each.id}/${level}/${cover}`] : [])]);
    });
    expect([...models.keys()].toSorted()).toEqual(names.toSorted());
    for (const { id } of produce) {
      const [best, middle, simplest] = LEVELS.map((level) => models.get(`${id}/${level}`)!.index!.count / 3);
      expect(best, id).toBeGreaterThan(middle!);
      expect(middle, id).toBeGreaterThanOrEqual(simplest!);
      // A leafy bunch has over a hundred leaves, but there are only four at each place.
      expect(simplest, id).toBeLessThan(id === 'coriander' ? 2500 : 2000);
    }
  });

  it('has models as large as the list says, around the middle of their outside, that show their own skin', () => {
    for (const each of produce) {
      const { cover, size } = heapsOf(each);
      const whole = new Box3().setFromPoints([`${each.id}/0`, ...(cover ? [`${each.id}/0/${cover}`] : [])].flatMap((name) => pointsOf(models.get(name)!)));
      const real = whole.getSize(new Vector3());
      expect(real.x, each.id).toBeCloseTo(size.width, 2);
      expect(real.y, each.id).toBeCloseTo(size.height, 2);
      expect(real.z, each.id).toBeCloseTo(size.depth, 2);
      const outside = new Box3().setFromPoints(pointsOf(models.get(cover ? `${each.id}/0/${cover}` : `${each.id}/0`)!));
      expect(outside.getCenter(new Vector3()).length(), each.id).toBeLessThan(0.001);
      const { uv } = models.get(`${each.id}/0`)!.attributes;
      const places = Array.from({ length: uv!.count * 2 }, (_, i) => uv!.getComponent(Math.floor(i / 2), i % 2));
      expect(Math.min(...places), each.id).toBeGreaterThanOrEqual(-0.001);
      expect(Math.max(...places), each.id).toBeLessThanOrEqual(1.001);
    }
  });

  it('has models that stay inside their bag or net', () => {
    for (const each of produce) {
      const { cover } = heapsOf(each);
      for (const level of cover ? LEVELS : []) {
        const [inside, outside] = ['', `/${cover}`].map((part) => new Box3().setFromPoints(pointsOf(models.get(`${each.id}/${level}${part}`)!)));
        expect(outside!.expandByScalar(0.002).containsBox(inside!), `${each.id}/${level}`).toBe(true);
      }
    }
  });

  it('has heaps of which nothing sticks through the shelf, in any model', () => {
    for (const [name, model] of models) {
      const points = pointsOf(model);
      for (const { place, rotation, scale } of heaps[name.split('/')[0]!]!.heaps.flat().map(readPiece)) {
        const turn = new Quaternion(rotation.x, rotation.up, rotation.y, rotation.w);
        const down = new Vector3(0, -1, 0).applyQuaternion(turn.invert());
        const lowest = place.up - scale * Math.max(...points.map((point) => point.dot(down)));
        expect(lowest, name).toBeGreaterThan(-0.005);
      }
    }
  });

  it('has a picture with room for the skin of every kind', () => {
    // The size of a WebP picture, less one, is near the start of the file.
    const picture = readFileSync('public/textures/produce.webp');
    expect(picture.toString('latin1', 8, 16)).toBe('WEBPVP8X');
    const [width, height] = [picture.readUIntLE(24, 3) + 1, picture.readUIntLE(27, 3) + 1];
    expect(width).toBe(SHEET_COLUMNS * SHEET_PIXELS);
    const numbers = produce.map(sheetNumberOf);
    expect(new Set(numbers).size).toBe(produce.length);
    expect((Math.floor(Math.max(...numbers) / SHEET_COLUMNS) + 1) * SHEET_PIXELS).toBeLessThanOrEqual(height);
  });

  it('lists pieces after everything they lie on, and never two in the same spot', () => {
    for (const [id, { size, heaps: list }] of Object.entries(heaps)) {
      const { width, depth, height } = size;
      const [narrow, wide] = [Math.min(width, depth, height), Math.max(width, depth, height)];
      // The middles of round things are about a whole width apart. Long things can cross, and leaves are soft.
      const apart = narrow * (wide / narrow < 1.35 && !heaps[id]!.cover ? 0.65 : 0.2);
      for (const heap of list) {
        const pieces = heap.map(readPiece);
        pieces.forEach(({ place, scale, on }, index) => {
          expect(on.every((below) => below < index), id).toBe(true);
          for (const other of pieces.slice(0, index)) {
            const distance = Math.hypot(place.x - other.place.x, place.y - other.place.y, place.up - other.place.up);
            expect(distance, `${id}, piece ${index + 1}`).toBeGreaterThan((apart * (scale + other.scale)) / 2);
          }
        });
      }
    }
  });
});

describe('writePiece', () => {
  it('can be read again, with a direction that is exactly as long as it should be', () => {
    const piece = { place: { x: 0.12, y: -0.0345, up: 0.05 }, rotation: { x: 0.5, y: -0.5, up: 0.5, w: 0.5 }, scale: 1.05, on: [0, 3] };
    expect(readPiece(writePiece(piece))).toEqual(piece);
    const { rotation } = readPiece(writePiece({ ...piece, rotation: { x: 0.12341, y: 0.33333, up: 0, w: Math.sqrt(1 - 0.12341 ** 2 - 0.33333 ** 2) } }));
    expect(Math.hypot(rotation.x, rotation.y, rotation.up, rotation.w)).toBeCloseTo(1, 12);
  });
});

describe('heaps on the shelves', () => {
  it('lie in a blue bin if they would roll off, and on the shelf itself if not', () => {
    for (const each of produce) {
      for (const code of each.locations) {
        const { bay } = locationOf.get(code)!;
        expect(trayAt({ code, bay }, layout.racks), `${each.id} at ${code}`).toBe(heapsOf(each).kept === 'bin' ? 'blue-bin' : undefined);
      }
    }
  });

  it('stay inside their place, whichever way the rack faces', () => {
    const facings = new Set<string>();
    for (const unit of stores.flat()) {
      const { space, facing } = locationOf.get(unit.location)!;
      facings.add(facing);
      const { min, max } = spaceOf(unit);
      // Leaves stick out of the open end of their bag, and reach over the bags next to them.
      const leafy = heapsOf(unit.product).cover === 'film' ? 0.05 : 0.005;
      const past = Math.max(space.x - min.x, max.x - space.x - space.width, space.y - min.z, max.z - space.y - space.depth);
      expect(past, unit.id).toBeLessThan(leafy);
      expect(min.y, unit.id).toBeGreaterThan(space.up - 0.01);
      expect(max.y, unit.id).toBeLessThan(space.up + space.height);
    }
    expect(facings).toEqual(new Set(['high', 'left', 'right']));
  });

  it('rest on the shelf or on pieces that are still there', () => {
    for (const store of stores) {
      const byId = new Map(store.map((unit) => [unit.id, unit]));
      for (const unit of store) {
        for (const id of unit.on) expect(byId.get(id)?.location, `${unit.id} on ${id}`).toBe(unit.location);
        // The simplest models have fewer corners, so their lowest one is a little higher.
        if (unit.on.length === 0) expect(spaceOf(unit).min.y, unit.id).toBeLessThan(locationOf.get(unit.location)!.space.up + 0.01);
      }
    }
  });

  it('look different from their neighbours, but the same for the same seed', () => {
    expect(stockShelves(produce, locations, 1)).toEqual(stores[0]);
    const [first, next] = ['A', 'B'].map((bin) => stores[0]!.filter(({ location }) => location === `L0-FV-005-03-${bin}`));
    const { x, y } = { x: next![0]!.x - first![0]!.x, y: next![0]!.y - first![0]!.y };
    const copied = first!.filter((unit, i) => next![i] && Math.hypot(next![i]!.x - unit.x - x, next![i]!.y - unit.y - y) < 0.001);
    expect(copied.length).toBeLessThan(first!.length / 2);
  });

  it('can be set to a chosen number, up to what was simulated', () => {
    const code = 'L0-FV-005-03-B';
    const count = (wanted: number) => stockShelves(produce, locations, 1, { [code]: wanted }).filter(({ location }) => location === code).length;
    expect([1, 7, 16].map(count)).toEqual([1, 7, 16]);
    expect(() => count(999)).toThrow(`999 of "tomato" do not fit in ${code}`);
  });
});

describe('holding loose pieces', () => {
  const lying = (id: string, scale: number): Unit =>
    ({ id: '', product: product(id), location: '', x: 0, y: 0, up: 0, turn: 0, rotation: { x: 0, y: 0, up: 0, w: 1 }, on: [], piece: { scale } });

  it('pinches small ones and takes two hands for large ones', () => {
    const ways = (id: string) => graspsFor(product(id)).map(({ way, on }) => `${way} ${on}`);
    expect(ways('tomato')).toEqual([expect.stringMatching(/^pinch /)]);
    expect(ways('watermelon')).toEqual([expect.stringMatching(/^two hands /)]);
    expect(ways('cabbage')).toEqual([expect.stringMatching(/^two hands /)]);
    // Bags by their edge, and nets by the knot, however large they are.
    expect(ways('spinach')).toEqual(['pinch edge']);
    expect(ways('potato-net')).toEqual(['pinch neck']);
    expect(handsNeeded(product('potato-net'))).toBe(1);
  });

  it('puts both fingers on the skin, also of a piece that is larger than usual', () => {
    for (const { id } of bare) {
      const mesh = new Mesh(models.get(`${id}/0`)!, new MeshBasicMaterial());
      mesh.scale.setScalar(1.1);
      mesh.updateMatrixWorld();
      const [{ on, point, opening }] = graspsOn(lying(id, 1.1)) as [ReturnType<typeof graspsOn>[number]];
      const outwards = on === 'sides' ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1);
      const middle = new Vector3(point.x, point.up, point.y);
      // Beans and chillies are bent, so a straight line can miss their thin middle. Fingers are wider than that.
      if (opening! < 0.025) continue;
      const [hit] = new Raycaster(middle.clone().add(outwards), outwards.clone().negate()).intersectObject(mesh);
      expect(hit, id).toBeDefined();
      // Skins are bumpy, so the opening is how far apart the fingers start, not end.
      expect(1 - hit!.distance, id).toBeGreaterThan(opening! * 0.25);
      // The middle of its weight is not quite the middle of its outline.
      expect(1 - hit!.distance, id).toBeLessThan(opening! * 0.56);
    }
  });

  it('balances in the middle of the piece', () => {
    expect(balanceOn(lying('tomato', 1))).toEqual({ x: 0, y: 0, up: 0 });
  });
});
