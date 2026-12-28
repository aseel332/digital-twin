import { fill, type Pen } from './pen.ts';
import type { Panel } from './print-layout.ts';

/** Plain colours for things that are made of many small parts. */
export const COLOUR_CHART = {
  red: '#c4302b', green: '#2f9b4a', blue: '#2766b8', yellow: '#e3b21f', pink: '#d8588f', black: '#26272a',
  steel: '#a9aeb2', string: '#d9d2bd', straw: '#cfae66', grass: '#b8944a', husk: '#dcc588', cotton: '#e9e6dd', wool: '#d6d1c4',
  white: '#eeeeea', cream: '#e2dccb', grey: '#8b9095', 'dark-grey': '#4a4e53', orange: '#d9691e', rubber: '#1b1c1e', shadow: '#101113',
  locker: '#b9c2c9', 'locker-door': '#8fa5b5', wood: '#b88a5a', 'wood-edge': '#7c5836', kraft: '#c4a57c', 'kraft-dark': '#a98a62',
  water: '#a9cfe4', 'deep-water': '#7fb4d3', tape: '#b98d50', brass: '#b8963e', chrome: '#d3d7da', navy: '#22304f',
} as const;

export type Colour = keyof typeof COLOUR_CHART;

/** The part of a sheet that is free for a picture. The chart is below it. */
export const PICTURE = { x: 0, y: 0, width: 1, height: 0.75 } as const satisfies Panel;
const COLUMNS = 16;
const SQUARE = 1 / COLUMNS;

/** The middle of a colour on the chart. It has no size, so every point of a part gets exactly that colour. */
export function colourPanel(colour: Colour): Panel {
  const index = Object.keys(COLOUR_CHART).indexOf(colour);
  return { x: ((index % COLUMNS) + 0.5) * SQUARE, y: PICTURE.height + (Math.floor(index / COLUMNS) + 0.5) * SQUARE, width: 0, height: 0 };
}

export function drawColours(pen: Pen, size: number): void {
  const side = size * SQUARE;
  Object.values(COLOUR_CHART).forEach((colour, i) => {
    fill(pen, colour, { x: (i % COLUMNS) * side, y: size * PICTURE.height + Math.floor(i / COLUMNS) * side, width: side, height: side });
  });
}
