import { BinaryBitmap, Code128Reader, DecodeHintType, GlobalHistogramBinarizer, RGBLuminanceSource } from '@zxing/library';
import { describe, expect, it } from 'vitest';
import { crateWorld, typeOf } from '../../scripts/truck/fill.ts';
import { cornersOf } from '../../scripts/truck/physics.ts';
import { extentsOf } from '../../scripts/truck/shapes.ts';
import type { Equipment } from '../../src/layout/equipment.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT as layout } from '../../src/layout/store-layout.ts';
import { bagFor, goodsOf, isClosedBag, itemsIn, litresOf, ORDERS, orderBy, weightOf } from '../../src/orders/orders.ts';
import { deliveredUnits, fillOf, wholeOf } from '../../src/parcels/loads.ts';
import { containerOf, orderFill } from '../../src/parcels/parcels.ts';
import { readItem } from '../../src/parcels/saved.ts';
import { BAG_PRINT, drawBag, ORDER_LABEL, orderCode } from '../../src/products/bag-art.ts';
import { packOf, productById } from '../../src/products/catalogue.ts';
import { containerAround, detailsOf } from '../../src/ui/details.ts';
import { printOf } from '../../src/world/equipment.ts';
import { testPen } from './test-pen.ts';

const { types } = layout;
const numbers = Object.keys(ORDERS);
const store = openScene(layout)!;
const inStage = (...stages: string[]): string[] => numbers.filter((number) => stages.includes(orderBy(number).stage));
const thing = (id: string): Equipment => store.equipment.find((each) => each.id === id)!;

describe('orders', () => {
  it.each(numbers)('%s has products that the store sells, and fits in one bag that a rider can carry', (number) => {
    const order = orderBy(number);
    for (const { product, count } of goodsOf(order)) {
      expect(productById(product).locations.length, product).toBeGreaterThan(0);
      expect(count, product).toBeGreaterThan(0);
      expect(Number.isInteger(count), product).toBe(true);
    }
    expect(weightOf(order)).toBeLessThan(5);
    const { width, depth, height } = types[bagFor(order)]!.size;
    // Things never fill a bag without gaps between them.
    expect(litresOf(order)).toBeLessThan(width * depth * height * 1000 * 0.6);
    // What has to stay upright stands under the fold.
    for (const { product } of goodsOf(order)) {
      const { size } = productById(product);
      if (packOf(productById(product)).upright) expect(size.height, product).toBeLessThan(height - 0.02);
      else expect(Math.max(size.width, size.depth, size.height), product).toBeLessThan(Math.hypot(width, depth));
    }
  });

  it('each have a pigeonhole of their own', () => {
    const taken = numbers.map((number) => orderBy(number).pigeonhole);
    expect(new Set(taken).size).toBe(numbers.length);
    expect(Math.min(...taken)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...taken)).toBeLessThanOrEqual(90);
  });

  it('are at every stage, and use both sizes of bag', () => {
    expect(inStage('picked', 'packing', 'packed')).toHaveLength(3);
    expect(inStage('waiting').length).toBeGreaterThan(20);
    expect(new Set(numbers.map((number) => bagFor(orderBy(number))))).toEqual(new Set(['packed-bag', 'low-packed-bag']));
    expect(() => orderBy('1')).toThrow('"1"');
  });

  it('are packed in a full bag if a tall bottle would not fit upright in a low one', () => {
    const order = (goods: Record<string, number>) => ({ stage: 'waiting', pigeonhole: 1, goods }) as const;
    const small = order({ 'green-chilli-sauce': 1 });
    const { height } = productById('green-chilli-sauce').size;
    expect(litresOf(small)).toBeLessThan(4);
    expect(bagFor(small)).toBe(height > 0.2 ? 'packed-bag' : 'low-packed-bag');
    expect(bagFor(order({ 'neem-soap': 2 }))).toBe('low-packed-bag');
    expect(bagFor(order({ 'toilet-rolls': 1 }))).toBe('packed-bag');
  });
});

describe('orders that are packed in MuJoCo', () => {
  const fills = inStage('picked', 'packing').flatMap((number) => (['crate', 'paper-bag'] as const).map((into) => ({ number, into, name: orderFill(number, into) })));

  it.each(fills)('$name has every item of its order', ({ number, into, name }) => {
    const { order, products, items } = fillOf(name);
    expect(order).toBe(number);
    expect(containerOf(name, fillOf(name))).toBe(into);
    const counts = Map.groupBy(items.map(readItem), ({ index }) => products[index]!);
    expect(Object.fromEntries([...counts].map(([product, all]) => [product, all.length]))).toEqual(orderBy(number).goods);
  });

  it.each(fills.filter(({ into }) => into === 'paper-bag'))('$name has heavy things at the bottom, nothing on top of fragile ones, and closes', ({ name }) => {
    // The top of the bag is folded over above the highest item.
    const bodies = crateWorld(name, typeOf('paper-bag'), fillOf(name)).bodies.slice(1);
    expect(Math.max(...bodies.map((body) => extentsOf(cornersOf(body, body)).high.up))).toBeLessThan(types['packed-bag']!.size.height);
    const bag: Equipment = { ...thing('packing-bag-2'), fill: name };
    const units = deliveredUnits({ equipment: [bag], sacks: [] }, types);
    const carried = new Map<string, number>();
    for (const { on, product } of units) for (const below of on) carried.set(below, (carried.get(below) ?? 0) + product.weight / on.length);
    for (const { id, product } of units) expect(carried.get(id) ?? 0, id).toBeLessThanOrEqual(packOf(product).carries + 0.001);
    const byHeight = units.toSorted((a, b) => a.up - b.up);
    const half = Math.ceil(byHeight.length / 2);
    const weigh = (some: typeof units): number => some.reduce((sum, { product }) => sum + product.weight, 0) / some.length;
    expect(weigh(byHeight.slice(0, half))).toBeGreaterThan(weigh(byHeight.slice(half)));
  });
});

describe('packing tables', () => {
  it('show how an order goes from its crate to a closed bag', () => {
    const [picked, packing, packed] = (['picked', 'packing', 'packed'] as const).map((stage) => inStage(stage)[0]!);
    expect(thing('packing-crate-1').fill).toBe(orderFill(picked!, 'crate'));
    expect(thing('packing-bag-1').fill).toBeUndefined();
    expect(thing('packing-bag-2').fill).toBe(orderFill(packing!, 'paper-bag'));
    expect(thing('packing-crate-2').fill).toBeUndefined();
    expect(thing('packing-bag-3')).toMatchObject({ type: bagFor(orderBy(packed!)), order: packed });
    expect([1, 2, 3, 4].map((station) => thing(`packing-screen-${station}`).order)).toEqual([picked, packing, packed, undefined]);
  });

  it('each have a screen, a label printer, a scanner and new bags', () => {
    for (const station of [1, 2, 3, 4]) {
      const table = thing(`packing-table-${station}`);
      for (const type of ['order-screen', 'label-printer', 'handheld-scanner', 'bag-bundle']) {
        const own = store.equipment.filter((each) => each.type === type && Math.abs(each.x - table.x) < table.size.width / 2 && Math.abs(each.y - table.y) < table.size.depth / 2);
        expect(own.map(({ up }) => up), `${type} at ${table.id}`).toEqual([table.size.height]);
      }
    }
  });
});

describe('closed bags', () => {
  const bags = store.equipment.filter(({ type }) => isClosedBag(type));

  it('weigh as much as the order in them, and say which order that is', () => {
    expect(bags).toHaveLength(inStage('waiting', 'packed').length);
    const bag = bags.find(({ order }) => order === '7458')!;
    const order = orderBy('7458');
    expect(wholeOf(bag).weight).toBeCloseTo(weightOf(order) + types[bag.type]!.handling!.weight);
    const facts = Object.fromEntries(detailsOf(bag).facts);
    expect(facts).toMatchObject({ Place: 'P-063', Holds: `Order 7458: ${itemsIn(order)} items for pigeonhole P-063` });
    // A screen that shows an order doesn't weigh more because of it.
    expect(wholeOf(thing('packing-screen-1')).weight).toBeCloseTo(types['order-screen']!.handling!.weight);
    expect(Object.fromEntries(detailsOf(thing('packing-bag-2')).facts)['Packed with']).toBe('Order 7461: 7 items, 4 products');
  });

  it('can be opened by themselves, as can the crate or open bag around an item', () => {
    expect(containerAround(bags[0]!, store.equipment)).toBe(bags[0]!.id);
    expect(openScene(layout, bags[0]!.id)!.equipment.map(({ order }) => order)).toEqual([bags[0]!.order]);
    const units = deliveredUnits(store, types);
    for (const id of ['packing-crate-1', 'packing-bag-2']) {
      expect(containerAround(units.find(({ location }) => location === id)!, store.equipment)).toBe(id);
      expect(openScene(layout, id)!.equipment[0]!.fill).toBe(thing(id).fill);
    }
    // There is nothing more to see in an empty bag, or in a table.
    for (const id of ['packing-bag-1', 'packing-table-1']) expect(containerAround(thing(id), store.equipment)).toBeUndefined();
  });

  it('have a label with the order, the pigeonhole and a barcode, in letters that are loaded in time', () => {
    for (const bag of bags) {
      const { pen, words, areas } = testPen();
      const { draw, text } = printOf(bag)!;
      draw(pen, 1024);
      expect(words, bag.id).toEqual(expect.arrayContaining([`ORDER ${bag.order}`, String(orderBy(bag.order!).pigeonhole)]));
      expect([...new Set(words.join(''))].filter((letter) => !text.includes(letter))).toEqual([]);
      for (const { x, y, width, height } of areas) {
        expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
        // Only the fibres of the paper run on past the edge.
        expect(Math.max(x + width, y + height)).toBeLessThanOrEqual(1024 * 1.024);
      }
    }
    expect(new Set(bags.map((bag) => printOf(bag)!.key)).size).toBe(bags.length);
    // Bags that nobody has packed yet have no label.
    const { pen, words } = testPen();
    drawBag(pen, undefined, 1024);
    expect(words.join('')).not.toContain('ORDER');
  });

  it('have a barcode that scans as the order, with bars that are wide enough to see', () => {
    const { label } = BAG_PRINT;
    expect(label.width / label.height).toBeCloseTo(ORDER_LABEL.width / ORDER_LABEL.height);
    const reader = new Code128Reader();
    for (const { order } of bags) {
      const { pen, areas } = testPen();
      drawBag(pen, order, 2048);
      // The barcode is the last thing that is drawn.
      const last = areas.at(-1)!;
      const bars = areas.filter(({ y, height }) => y === last.y && height === last.height);
      expect(Math.min(...bars.map(({ width }) => width))).toBeGreaterThanOrEqual(4);
      const [across, down] = [1200, 40];
      const line = Array.from({ length: across }, (_, x) => (bars.some((bar) => bar.x <= x && x < bar.x + bar.width) ? 0 : 255));
      const picture = new Uint8ClampedArray(across * down).map((_, i) => line[i % across]!);
      const bitmap = new BinaryBitmap(new GlobalHistogramBinarizer(new RGBLuminanceSource(picture, across, down)));
      expect(reader.decode(bitmap, new Map([[DecodeHintType.TRY_HARDER, true]])).getText()).toBe(orderCode(order!));
    }
  });
});
