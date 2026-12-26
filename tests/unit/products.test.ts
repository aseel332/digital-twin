import {
  BinaryBitmap,
  DecodeHintType,
  EAN13Reader,
  GlobalHistogramBinarizer,
  RGBLuminanceSource,
} from '@zxing/library';
import { describe, expect, it } from 'vitest';
import { barcodeBars } from '../../src/labels/barcode.ts';
import { rackBays, shelfLocations } from '../../src/layout/racks.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { allNodes, buildTree } from '../../src/layout/tree.ts';
import { packOf, PRODUCTS } from '../../src/products/catalogue.ts';
import { balancePoint, graspsFor, handsNeeded } from '../../src/products/handling.ts';
import { printLayout } from '../../src/products/print-layout.ts';

const codes = new Set(
  rackBays(allNodes(buildTree(layout))).flatMap((bay) => shelfLocations(bay, layout.racks).map(({ code }) => code)),
);
const product = (id: string) => PRODUCTS.find((each) => each.id === id)!;

describe('product list', () => {
  it('has 100 products, in every kind of pack', () => {
    expect(PRODUCTS).toHaveLength(100);
    expect(new Set(PRODUCTS.map((each) => each.id)).size).toBe(100);
    const shapes = Map.groupBy(PRODUCTS, (each) => packOf(each).shape);
    expect(new Set(shapes.keys())).toEqual(new Set(['box', 'bottle', 'can', 'jar', 'tub', 'packet']));
    expect(shapes.get('packet')).toHaveLength(40);
  });

  it('gives each shelf location to one product at most', () => {
    const used = PRODUCTS.flatMap((each) => each.locations);
    expect(used.filter((code) => !codes.has(code))).toEqual([]);
    expect(new Set(used).size).toBe(used.length);
    expect(PRODUCTS.filter((each) => each.locations.length === 0)).toEqual([]);
  });

  it('stores everything in a zone that exists', () => {
    const zones = layout.zones.map((zone) => zone.id);
    for (const { id, zone } of PRODUCTS) expect(zones, id).toContain(zone);
  });

  it('has believable sizes and weights', () => {
    for (const { id, size, weight, ...rest } of PRODUCTS) {
      const { shape } = packOf({ id, size, weight, ...rest });
      const { width, depth, height } = size;
      expect(Math.min(width, depth, height), id).toBeGreaterThan(0.02);
      expect(Math.max(width, depth, height), id).toBeLessThan(0.4);
      if (shape !== 'box' && shape !== 'packet') expect(width, `${id} is round`).toBe(depth);

      // Compared with water, chips and corn flakes are very light and full cans a bit heavy.
      const filled = { box: 1, packet: 0.6 }[shape as string] ?? Math.PI / 4;
      const density = weight / (width * depth * height * filled * 1000);
      expect(density, id).toBeGreaterThan(0.07);
      expect(density, id).toBeLessThan(1.45);
    }
  });

  it('weighs a little more than what is inside', () => {
    for (const { id, net, weight } of PRODUCTS) {
      const [amount, unit] = net.split(' ') as [string, string];
      const inside = { g: 0.001, kg: 1, ml: 0.0009, L: 0.9 }[unit];
      if (inside) expect(weight, id).toBeGreaterThan(Number(amount) * inside);
    }
  });

  it('keeps heavy products off the high shelves', () => {
    const high = PRODUCTS.filter(({ weight, locations }) => weight > 0.7 && locations.some((code) => /-0[56]-/.test(code)));
    expect(high.map((each) => each.id)).toEqual([]);
  });

  it('has barcodes that scan, and that no real shop uses', () => {
    const reader = new EAN13Reader();
    for (const { id, barcode } of PRODUCTS) {
      expect(barcode, id).toMatch(/^20\d{11}$/);
      const bars = [...`${'0'.repeat(12)}${barcodeBars(barcode, 'EAN13')}${'0'.repeat(12)}`].flatMap((bar) => [bar, bar]);
      const picture = new Uint8ClampedArray(bars.length * 40).map((_, i) => (bars[i % bars.length] === '1' ? 0 : 255));
      const bitmap = new BinaryBitmap(new GlobalHistogramBinarizer(new RGBLuminanceSource(picture, bars.length, 40)));
      expect(reader.decode(bitmap, new Map([[DecodeHintType.TRY_HARDER, true]])).getText()).toBe(barcode);
    }
    expect(new Set(PRODUCTS.map((each) => each.barcode)).size).toBe(100);
  });

  it('names the pack when it is unknown', () => {
    expect(() => packOf({ ...product('hing'), pack: 'basket' })).toThrow('"basket"');
  });
});

describe('graspsFor', () => {
  it('finds a way to hold every product, on the product itself', () => {
    for (const each of PRODUCTS) {
      const grasps = graspsFor(each);
      expect(grasps.length, each.id).toBeGreaterThan(0);
      for (const { point, opening } of grasps) {
        expect(point.up, each.id).toBeGreaterThan(0);
        expect(point.up, each.id).toBeLessThanOrEqual(each.size.height);
        expect(Math.abs(point.y), each.id).toBeLessThanOrEqual(each.size.depth / 2);
        if (opening !== undefined) expect(opening, each.id).toBeLessThanOrEqual(0.11);
      }
    }
  });

  it('uses the narrow sides of a box, and the body or neck of a bottle', () => {
    const ways = (id: string) => graspsFor(product(id)).map(({ way, on }) => `${way} ${on}`);
    expect(ways('corn-flakes')).toEqual(['suction top', 'suction front', 'pinch front and back']);
    expect(ways('water-1l')).toEqual(['pinch body', 'pinch neck']);
    // Too wide for a gripper, so only its lid is left.
    expect(ways('butter-cookies')).toEqual(['suction top']);
    // The seal of a light packet holds. That of a sack of flour could tear.
    expect(ways('toor-dal')).toEqual(['suction front', 'pinch seal']);
    expect(ways('chakki-atta')).toEqual(['suction front']);
  });
});

describe('handling', () => {
  it('puts the balance point of a bottle below its middle', () => {
    expect(balancePoint(product('water-1l')).up).toBeLessThan(product('water-1l').size.height / 2);
    expect(balancePoint(product('corn-flakes')).up).toBeCloseTo(product('corn-flakes').size.height / 2);
  });

  it('asks for two hands only for wide or heavy things', () => {
    expect(handsNeeded(product('hing'))).toBe(1);
    expect(handsNeeded(product('butter-cookies'))).toBe(2);
    expect(handsNeeded({ ...product('hing'), weight: 5 })).toBe(2);
  });
});

describe('printLayout', () => {
  it('fits every side on the print, without overlaps or stretching', () => {
    for (const each of PRODUCTS) {
      const { kind, ...sides } = printLayout(each);
      const panels = Object.values(sides);
      for (const panel of panels) {
        expect(panel.x + panel.width, each.id).toBeLessThanOrEqual(1.000001);
        expect(panel.y + panel.height, each.id).toBeLessThanOrEqual(1.000001);
        for (const other of panels) {
          const apart =
            panel === other ||
            panel.x + panel.width <= other.x + 1e-9 ||
            other.x + other.width <= panel.x + 1e-9 ||
            panel.y + panel.height <= other.y + 1e-9 ||
            other.y + other.height <= panel.y + 1e-9;
          expect(apart, each.id).toBe(true);
        }
      }
      const layoutOf = printLayout(each);
      if (layoutOf.kind === 'box') {
        expect(layoutOf.front.width / layoutOf.front.height, kind).toBeCloseTo(each.size.width / each.size.height);
      } else if (layoutOf.kind === 'packet') {
        const { width, length } = packOf(each).film!;
        for (const sheet of [layoutOf.front, layoutOf.back]) expect(sheet.width / sheet.height, each.id).toBeCloseTo(width / length);
      }
    }
  });
});
