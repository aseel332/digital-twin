import { turnOf, turnPoint } from '../layout/rotation.ts';
import type { Position, Rotation } from '../layout/types.ts';
import { flatPacketsOf, packetScale, packOf, productById } from '../products/catalogue.ts';
import { balanceOn } from '../products/handling.ts';
import type { Unit } from '../products/stock.ts';
import type { Product } from '../products/types.ts';
import { readItem } from './saved.ts';
import type { SavedFill } from './types.ts';

/** One product, lying at any angle. For packets and loose pieces, `look` says which model or size. */
export function unitAt(product: Product, look: number, place: Position, rotation: Rotation): Pick<Unit, 'product' | 'x' | 'y' | 'up' | 'turn' | 'rotation' | 'packet' | 'piece'> {
  const { shape } = packOf(product);
  return {
    ...{ product, ...place, rotation, turn: turnOf(rotation) },
    ...(shape === 'packet' && { packet: { model: flatPacketsOf(product)[look]!, scale: packetScale(product) } }),
    ...(shape === 'produce' && { piece: { scale: look } }),
  };
}

/** The weight of everything in a crate, and the height of its balance point above the floor of the crate. */
export function goodsIn({ products, items }: SavedFill): { weight: number; balance: number } {
  let [weight, moment] = [0, 0];
  for (const { index, look, place, rotation } of items.map(readItem)) {
    const unit: Unit = { ...unitAt(productById(products[index]!), look, place, rotation), id: '', location: '', on: [] };
    const own = unit.product.weight * (unit.piece ? look ** 3 : 1);
    weight += own;
    moment += own * (place.up + turnPoint(rotation, balanceOn(unit)).up);
  }
  return { weight, balance: weight > 0 ? moment / weight : 0 };
}

interface Heavy {
  weight: number;
  /** The height of its balance point. */
  balance: number;
}

/** Two things that are carried as one. */
export function together(one: Heavy, other: Heavy): Heavy {
  const weight = one.weight + other.weight;
  return { weight, balance: (one.weight * one.balance + other.weight * other.balance) / weight };
}
