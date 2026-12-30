import { describe, expect, it } from 'vitest';
import { stockLocations } from '../../src/layout/equipment.ts';
import { openScene } from '../../src/layout/open-scene.ts';
import { STORE_LAYOUT } from '../../src/layout/store-layout.ts';
import { pilesOf, PRODUCTS } from '../../src/products/catalogue.ts';
import { gripBetween } from '../../src/products/measurements.ts';
import { stockShelves } from '../../src/products/stock.ts';
import { detailsOf } from '../../src/ui/details.ts';

const place = { location: 'L0-A1-012-02-B', x: 0, y: 0, up: 0, turn: 0, on: [] };
const product = (id: string) => PRODUCTS.find((each) => each.id === id)!;

describe('detailsOf', () => {
  it('describes a stacked glass jar', () => {
    const jar = { ...place, id: 'L0-A1-012-02-B/4', on: ['L0-A1-012-02-B/3'], product: product('forest-honey') };
    const { title, localName, facts, grasps } = detailsOf(jar);
    expect(title).toBe('Meethora Forest Honey');
    expect(localName).toBe('जंगल का शहद');
    expect(Object.fromEntries(facts)).toMatchObject({
      Place: 'L0-A1-012-02-B, item 4, on top of item 3',
      Price: '₹235 for 500 g',
      Size: '75 × 75 × 125 mm',
      Weight: '720 g',
      Grip: `${gripBetween('glass', 'metal').grip} on metal`,
      Handling: 'One hand, fragile, keep upright, can carry 1.5 kg',
    });
    expect(grasps).toEqual([
      { way: 'pinch', text: 'Pinch the body, 75 mm apart' },
      { way: 'suction', text: 'Suction on the top' },
    ]);
  });

  it('uses kilograms for heavy things, and leaves out what does not apply', () => {
    const bottle = { ...place, id: 'L0-A1-012-02-B/1', product: product('water-1l') };
    expect(Object.fromEntries(detailsOf(bottle).facts)).toMatchObject({
      Place: 'L0-A1-012-02-B, item 1',
      Weight: '1.03 kg',
      Handling: 'One hand, keep upright, nothing on top',
    });
  });

  it('describes a full carton, which takes two hands', () => {
    const carton = openScene(STORE_LAYOUT)!.equipment.find(({ id }) => id === 'carton-1')!;
    const { title, localName, facts, grasps } = detailsOf(carton);
    expect(title).toBe('Large carton');
    expect(localName).toBeUndefined();
    expect(Object.fromEntries(facts)).toMatchObject({
      Place: 'carton-1',
      Holds: '20 × Annavik Toor Dal, 1 kg',
      Size: '450 × 350 × 320 mm',
      Weight: '20.90 kg',
      Grip: `${gripBetween('cardboard', 'metal').grip} on metal`,
      Handling: 'Two hands, keep upright, can carry 60 kg',
    });
    expect(grasps).toEqual([
      { way: 'two hands', text: 'Two hands on the sides, 450 mm apart' },
      { way: 'suction', text: 'Suction on the top' },
    ]);
  });

  it('says which bottles are in a case', () => {
    const { facts, grasps } = detailsOf({ ...place, id: 'L0-B1-004-01-A/1', product: product('water-1l-case') });
    expect(Object.fromEntries(facts)).toMatchObject({ Holds: '12 × Jharnova Drinking Water, 1 L', Weight: '12.42 kg' });
    expect(grasps).toEqual([{ way: 'two hands', text: 'Two hands on the sides, 312 mm apart' }]);
  });

  it('puts hands around the narrow side of a sack, whichever way it lies', () => {
    const rice = product('rice-25kg');
    const texts = pilesOf(rice).piles[0]!.map((model) => {
      const packet = { model, scale: { width: 1, depth: 1, height: 1 } };
      return detailsOf({ ...place, id: 'L0-B1-001-01-A/1', product: rice, packet }).grasps.at(-1)!.text;
    });
    expect(new Set(texts.map((text) => text.replace(/, \d+ mm apart/, '')))).toEqual(
      new Set(['Two hands on the sides', 'Two hands on the front and back']),
    );
    for (const text of texts) expect(Number(/\d+/.exec(text)![0]), text).toBeLessThan(560);
  });

  it('measures the balance point of a packet as it lies on the shelf', () => {
    const units = stockShelves(PRODUCTS, stockLocations(openScene(STORE_LAYOUT)!, STORE_LAYOUT), 1);
    const packets = units.filter((unit) => unit.packet);
    const outside = packets.filter((unit) => {
      const { model: { high }, scale } = unit.packet!;
      const up = Number.parseInt(Object.fromEntries(detailsOf(unit).facts)['Balance point']!) / 1000;
      return up <= 0 || up >= high.up * scale.height;
    });
    expect(packets.length).toBeGreaterThan(300);
    expect(outside.map(({ id }) => id)).toEqual([]);
    // Things that stand keep their weight at a share of their height.
    const jar = { ...place, id: 'L0-A1-012-02-B/1', product: product('forest-honey') };
    expect(Object.fromEntries(detailsOf(jar).facts)['Balance point']).toMatch(/^(5|6)\d mm above its base$/);
  });

  it('gives a loose vegetable its own size and weight, measured from its middle', () => {
    const rotation = { x: 0, y: 0, up: 0, w: 1 };
    const tomato = (scale: number) => {
      const { facts, grasps } = detailsOf({ ...place, id: 'L0-FV-005-03-B/2', location: 'L0-FV-005-03-B', product: product('tomato'), rotation, piece: { scale } });
      const { Size, Weight, ...rest } = Object.fromEntries(facts);
      return { grams: Number.parseInt(Weight!), millimetres: Number.parseInt(Size!), rest, grasps };
    };
    const [usual, large] = [tomato(1), tomato(1.1)];
    expect(usual.rest).toMatchObject({ 'Balance point': 'In its middle', Price: expect.stringContaining('for 1 kg') });
    expect(usual.rest.Handling).toMatch(/^One hand, fragile/);
    expect(large.millimetres / usual.millimetres).toBeCloseTo(1.1, 1);
    // Twice as wide means eight times as heavy.
    expect(large.grams / usual.grams).toBeCloseTo(1.1 ** 3, 1);
    expect(large.grasps).toEqual([{ way: 'pinch', text: expect.stringMatching(/^Pinch the .*, \d+ mm apart$/) }]);
    expect(large.grasps).not.toEqual(usual.grasps);
  });

  it('says where a tray is, and leaves out what it does not hold', () => {
    const tray = openScene(STORE_LAYOUT)!.equipment.find(({ id }) => id === 'L0-A1-016-03-A/tray')!;
    const facts = Object.fromEntries(detailsOf(tray).facts);
    expect(facts).toMatchObject({ Place: 'L0-A1-016-03-A', Weight: '180 g', Handling: 'One hand, keep upright, nothing on top' });
    expect(facts).not.toHaveProperty('Holds');
  });

  it('names everything that a packet lies on, and pinches it by its seal', () => {
    const dal = product('toor-dal');
    const packet = { model: pilesOf(dal).piles[0]![0]!, scale: { width: 1, depth: 1, height: 1 } };
    const on = ['L0-A1-012-02-B/1', 'L0-A1-012-02-B/2'];
    const { facts, grasps } = detailsOf({ ...place, id: 'L0-A1-012-02-B/5', on, product: dal, packet });
    expect(Object.fromEntries(facts).Place).toBe('L0-A1-012-02-B, item 5, on top of item 1 and item 2');
    expect(grasps).toEqual([
      { way: 'suction', text: 'Suction on the front' },
      { way: 'pinch', text: 'Pinch the seal' },
    ]);
  });
});
