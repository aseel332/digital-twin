import { describe, expect, it } from 'vitest';
import { pilesOf, PRODUCTS } from '../../src/products/catalogue.ts';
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
