import { writeFileSync } from 'node:fs';
import { drawFloorPlan } from '../src/layout/floor-plan.ts';
import { STORE_LAYOUT } from '../src/layout/store-layout.ts';

const file = new URL('../docs/floor-plan.svg', import.meta.url);
writeFileSync(file, drawFloorPlan(STORE_LAYOUT));
console.log('Updated docs/floor-plan.svg');
