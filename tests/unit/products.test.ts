import {
  BinaryBitmap,
  DecodeHintType,
  EAN13Reader,
  GlobalHistogramBinarizer,
  RGBLuminanceSource,
} from '@zxing/library';
import { describe, expect, it } from 'vitest';
import { barcodeBars } from '../../src/labels/barcode.ts';
import { allLocations } from '../../src/layout/equipment.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { caseGrid, heapsOf, isBoxy, packOf, printedProduct, PRODUCTS } from '../../src/products/catalogue.ts';
import { balancePoint, graspsFor, handsNeeded } from '../../src/products/handling.ts';
import { printLayout } from '../../src/products/print-layout.ts';

const codes = new Set(allLocations(openScene(layout)!, layout.racks).map(({ code }) => code));
const product = (id: string) => PRODUCTS.find((each) => each.id === id)!;

describe('product list', () => {
  it('has enough products for a store, in every kind of pack', () => {
    expect(PRODUCTS).toHaveLength(500);
    expect(new Set(PRODUCTS.map((each) => each.id)).size).toBe(500);
    const shapes = Map.groupBy(PRODUCTS, (each) => packOf(each).shape);
    expect(new Set(shapes.keys())).toEqual(
      new Set(['box', 'bottle', 'can', 'spray', 'jar', 'tub', 'water-jar', 'packet', 'case', 'produce']),
    );
    // Their prints share one texture, which has room for this many.
    for (const [shape, own] of shapes) expect(own.length, shape).toBeLessThanOrEqual(256);
  });

  it('gives every product its own look', () => {
    const looks = PRODUCTS.map(({ brand, name, net, pack }) => `${brand} ${name}, ${net}, ${pack}`);
    expect(looks.filter((look, index) => looks.indexOf(look) !== index)).toEqual([]);
  });

  it('gives each shelf location to one product at most', () => {
    const used = PRODUCTS.flatMap((each) => each.locations);
    expect(used.filter((code) => !codes.has(code))).toEqual([]);
    expect(new Set(used).size).toBe(used.length);
    expect(PRODUCTS.filter((each) => each.locations.length === 0)).toEqual([]);
  });

  it('stores everything in a zone that exists', () => {
    const zones = layout.zones.map((zone) => zone.id);
    for (const { id, zone, locations } of PRODUCTS) {
      expect(zones, id).toContain(zone);
      const area = { racks: /^L0-A\d-/, bulky: /^L0-B1-/, produce: /^L0-FV-/, chiller: /^L0-CH-/, freezer: /^L0-FZ-/ }[zone]!;
      for (const code of locations) expect(code, id).toMatch(area);
    }
  });

  it('has believable sizes and weights', () => {
    for (const { id, size, weight, ...rest } of PRODUCTS) {
      const product = { id, size, weight, ...rest };
      const { shape } = packOf(product);
      const { width, depth, height } = size;
      const loose = shape === 'produce';
      // Beans and chillies are thin.
      expect(Math.min(width, depth, height), id).toBeGreaterThan(loose ? 0.007 : 0.02);
      expect(Math.max(width, depth, height), id).toBeLessThan(product.zone === 'bulky' ? 0.7 : 0.4);
      if (!isBoxy(product) && shape !== 'packet' && !loose) expect(width, `${id} is round`).toBe(depth);

      // Compared with water, chips and corn flakes are very light and full cans a bit heavy.
      // Leaves have more air between them than anything else.
      const leafy = product.pack === 'leafy-bag';
      const filled = { box: 1, case: 1, packet: 0.6, produce: 0.5 }[shape as string] ?? Math.PI / 4;
      const density = weight / (width * depth * height * filled * 1000);
      expect(density, id).toBeGreaterThan(leafy ? 0.025 : 0.07);
      expect(density, id).toBeLessThan(1.45);
    }
  });

  it('weighs a little more than what is inside', () => {
    // Loose fruit and vegetables have a price for each kilogram, and are weighed one by one.
    const packed = PRODUCTS.filter((each) => packOf(each).shape !== 'produce' || heapsOf(each).cover);
    for (const { id, category, net, weight } of packed) {
      // Such as 500 g, or 4 × 250 g.
      const [, count = 1, amount, unit = ''] = /^(?:(\d+) × )?([\d.]+) (\w+)$/.exec(net) ?? [];
      const inside = { g: 0.001, kg: 1, ml: 0.0009, L: 0.9 }[unit];
      // Half of ice cream is air.
      const air = category === 'Ice cream' && unit !== 'g' ? 0.5 : 1;
      if (inside) expect(weight, id).toBeGreaterThan(Number(count) * Number(amount) * inside * air);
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
    expect(new Set(PRODUCTS.map((each) => each.barcode)).size).toBe(PRODUCTS.length);
  });

  it('fills cases with bottles that touch, up to the edges', () => {
    const cases = PRODUCTS.filter(({ holds }) => holds);
    expect(cases.map(({ id }) => id)).toEqual(['water-1l-case', 'water-500ml-case']);
    for (const each of cases) {
      const bottle = printedProduct(each);
      const { across, deep } = caseGrid(each);
      expect(across * deep, each.id).toBe(each.holds!.count);
      expect(each.size.width, each.id).toBeCloseTo(across * bottle.size.width);
      expect(each.size.depth, each.id).toBeCloseTo(deep * bottle.size.depth);
      expect(each.size.height, each.id).toBe(bottle.size.height);
      expect(each.weight, each.id).toBeGreaterThan(each.holds!.count * bottle.weight);
      expect(each.net, each.id).toBe(`${each.holds!.count} × ${bottle.net}`);
      expect(printLayout(each), each.id).toEqual(printLayout(bottle));
    }
    expect(printedProduct(product('hing'))).toBe(product('hing'));
    expect(() => caseGrid(product('hing'))).toThrow('hing');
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
      for (const { way, point, opening } of grasps) {
        expect(point.up, each.id).toBeGreaterThan(0);
        expect(point.up, each.id).toBeLessThanOrEqual(each.size.height);
        expect(Math.abs(point.y), each.id).toBeLessThanOrEqual(each.size.depth / 2);
        if (opening !== undefined && way === 'pinch') expect(opening, each.id).toBeLessThanOrEqual(0.11);
        // Two hands are only for what is too much for one.
        if (way === 'two hands') expect(handsNeeded(each), each.id).toBe(2);
      }
    }
  });

  it('uses the narrow sides of a box, and the body or neck of a bottle', () => {
    const ways = (id: string) => graspsFor(product(id)).map(({ way, on }) => `${way} ${on}`);
    expect(ways('corn-flakes')).toEqual(['suction top', 'suction front', 'pinch front and back']);
    expect(ways('water-1l')).toEqual(['pinch body', 'pinch neck']);
    // Too wide for a gripper, so only its lid is left.
    expect(ways('butter-cookies')).toEqual(['two hands body', 'suction top']);
    // The seal of a light packet holds. That of a sack of flour could tear.
    expect(ways('toor-dal')).toEqual(['suction front', 'pinch seal']);
    expect(ways('chakki-atta')).toEqual(['two hands sides', 'suction front']);
  });

  it('takes two hands to bulky goods, and never uses suction on film with bottles or woven sacks', () => {
    const ways = (id: string) => graspsFor(product(id)).map(({ way, on }) => `${way} ${on}`);
    expect(ways('water-1l-case')).toEqual(['two hands sides']);
    // Large sacks sag, so hands go below them.
    expect(ways('rice-25kg')).toEqual(['two hands underneath', 'two hands sides']);
    expect(ways('water-20l')).toEqual(['two hands body', 'pinch neck']);
    expect(ways('mustard-oil-15l')).toEqual(['two hands sides', 'suction top', 'suction front']);
    for (const each of PRODUCTS.filter(({ zone }) => zone === 'bulky')) expect(graspsFor(each)[0]!.way, each.id).toBe('two hands');
  });

  it('starts with two hands for everything that needs them, and nothing else', () => {
    const wrong = PRODUCTS.filter((each) => (graspsFor(each)[0]!.way === 'two hands') !== (handsNeeded(each) === 2));
    expect(wrong.map(({ id }) => id)).toEqual([]);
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

describe('marks for vegetarian food', () => {
  it('are green for everything but eggs, as on real packs', () => {
    const others = PRODUCTS.filter(({ vegetarian }) => vegetarian === false);
    expect(others.length).toBeGreaterThan(0);
    for (const { name, category } of others) expect(`${name} ${category}`).toMatch(/egg/i);
    expect(PRODUCTS.filter(({ name, vegetarian }) => /\beggs?\b/i.test(name) && vegetarian !== false).map(({ id }) => id)).toEqual([]);
  });
});

describe('printLayout', () => {
  const printed = PRODUCTS.filter((each) => packOf(each).shape !== 'produce');

  it('refuses fruit and vegetables, which have a skin instead', () => {
    expect(() => printLayout(product('tomato'))).toThrow('"tomato" has no print');
  });

  it('fits every side on the print, without overlaps or stretching', () => {
    for (const each of printed) {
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
