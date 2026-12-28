import { centreOf, rectContains, rectsOverlap } from './geometry.ts';
import { buildTree, type StoreNode } from './tree.ts';
import type { Layout, Rect, Wall, Zone } from './types.ts';

/** Pixels per metre. */
const SCALE = 34;
const MARGIN = { left: 150, top: 70, right: 130, bottom: 118 };
/** Height of a zone's name on two lines, in metres. */
const NAME_ROOM = 1;
const SQUARE_FEET_PER_SQUARE_METRE = 10.7639;

const WALL_COLOUR = '#111';
const INSIDE_DOOR = '#1e8449';
const OUTSIDE_DOOR = '#c0392b';
const FLOW = '#c0392b';

interface TextOptions {
  size?: number;
  bold?: boolean;
  colour?: string;
  anchor?: 'start' | 'middle';
  turned?: boolean;
}

/** Draws docs/floor-plan.svg from the layout. */
export function drawFloorPlan(layout: Layout): string {
  const { width, depth } = layout.size;
  const zones = layout.zones.filter((zone) => !zone.outside);
  // Things inside a container can't be seen from above. Most loose things don't stay in place.
  const objects = buildTree(layout).children.flatMap((zone) => zone.children).filter(({ type, handling, bins }) => !handling || bins || layout.types[type!]!.onPlan);

  const area = width * depth;
  const squareFeet = Math.round((area * SQUARE_FEET_PER_SQUARE_METRE) / 100) * 100;
  const title = `Darkstore layout: ${width} m x ${depth} m (${area} sq m, about ${squareFeet.toLocaleString('en-US')} sq ft)`;

  const svgWidth = MARGIN.left + width * SCALE + MARGIN.right;
  const svgHeight = MARGIN.top + depth * SCALE + MARGIN.bottom;
  const lines = [
    '<!-- Drawn from data/layout.json by "npm run floor-plan". Edit the layout, not this file. -->',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgWidth} ${svgHeight}" font-family="Helvetica, Arial, sans-serif">`,
    `<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="${FLOW}"/></marker></defs>`,
    '<rect width="100%" height="100%" fill="#fff"/>',
    text(0, -1.15, title, { size: 18, bold: true, anchor: 'start' }),
    rect({ x: 0, y: 0, width, depth }, '#fafafa'),
    ...zones.map((zone) => rect(zone, zone.colour, '#777')),
    ...objects.map((object) => rect(object.box, object.colour ?? '#888', '#17375e')),
    ...layout.walls.flatMap(drawWall),
    ...layout.goodsFlow.map(arrow),
    ...zones.map((zone) => zoneLabel(layout, zone, objects)),
    ...objects.filter((object) => object.type === 'truck').map(({ box, name }) => label(box, [name])),
    ...aisleLabels(layout),
    ...legend(layout),
    '</svg>',
  ];
  return `${lines.join('\n')}\n`;
}

function zoneLabel(layout: Layout, zone: Zone, objects: StoreNode[]): string {
  if (zone.rackRows) return '';
  const { x, y } = centreOf(zone);
  if (zone.width <= 1) return text(x, y, zone.name, { bold: true, colour: '#fff', turned: true });
  if (zone.width < 3) return text(x, zone.y + 2.4, zone.name, { bold: true, turned: true });
  // Keep the name clear of objects and goods arrows.
  const middle = { x: zone.x, y: y - NAME_ROOM / 2, width: zone.width, depth: NAME_ROOM };
  const crowded =
    objects.some((object) => rectsOverlap(object.box, middle)) ||
    layout.goodsFlow.flat().some(([px, py]) => rectContains(zone, px!, py!));
  if (crowded) return text(x, zone.y + 0.6, zone.name, { bold: true });
  return label(zone, wrap(zone.name, zone.width), true);
}

function aisleLabels(layout: Layout): string[] {
  return layout.zones.flatMap((zone) =>
    (zone.rackRows ?? []).slice(0, -1).map((row, index) => {
      const next = zone.rackRows![index + 1]!;
      const bayDepth = layout.types['rack-bay']!.size.depth;
      const from = zone.y + row.y + row.aisles.length * bayDepth;
      const to = zone.y + next.y;
      return text(zone.x + zone.width * 0.4, (from + to) / 2, `Aisle ${next.aisles[0]} (${round(to - from)} m)`, {
        colour: '#555',
      });
    }),
  );
}

function drawWall(wall: Wall): string[] {
  const alongX = wall.width >= wall.depth;
  const doorColour = wall.outer ? OUTSIDE_DOOR : INSIDE_DOOR;
  return [
    rect(wall, WALL_COLOUR),
    ...(wall.openings ?? []).map(({ from, to }) =>
      rect(
        alongX
          ? { x: from, y: wall.y, width: to - from, depth: wall.depth }
          : { x: wall.x, y: from, width: wall.width, depth: to - from },
        '#fff',
        doorColour,
        2,
      ),
    ),
  ];
}

function legend(layout: Layout): string[] {
  const y = layout.size.depth + 0.75;
  const colour = (type: string): string => layout.types[type]!.colour;
  const swatch = (x: number, row: number, fill: string, name: string, stroke = '#333'): string[] => [
    rect({ x, y: y + row, width: 0.5, depth: 0.35 }, fill, stroke),
    text(x + 0.7, y + row + 0.18, name, { anchor: 'start' }),
  ];
  return [
    ...swatch(0, 0, colour('rack-bay'), 'Rack bay'),
    ...swatch(8, 0, colour('rack-bay-fast'), 'Fast-moving items'),
    ...swatch(14, 0, colour('packing-table'), 'Packing table'),
    arrow([[18.6, y + 0.18], [19.6, y + 0.18]]),
    text(19.8, y + 0.18, 'Goods flow', { anchor: 'start' }),
    ...swatch(22.7, 0, '#fff', 'Outside door', OUTSIDE_DOOR),
    rect({ x: 0, y: y + 0.96, width: 5, depth: 0.08 }, WALL_COLOUR),
    text(5.2, y + 1, '5 m', { anchor: 'start' }),
    ...swatch(8, 0.82, WALL_COLOUR, 'Wall'),
    ...swatch(14, 0.82, '#fff', 'Inside door or opening', INSIDE_DOOR),
    ...swatch(22.7, 0.82, colour('pallet'), 'Pallet'),
    ...swatch(0, 1.64, colour('rack-bay-cold'), 'Rack bay without panels'),
    ...swatch(8, 1.64, colour('motorcycle'), 'Motorcycle'),
    ...swatch(14, 1.64, colour('scooter'), 'Scooter'),
  ];
}

function rect(area: Rect, fill: string, stroke = 'none', strokeWidth = 1): string {
  return `<rect x="${pixelX(area.x)}" y="${pixelY(area.y)}" width="${round(area.width * SCALE)}" height="${round(area.depth * SCALE)}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"/>`;
}

function arrow(points: number[][]): string {
  const path = points.map(([x, y]) => `${pixelX(x!)},${pixelY(y!)}`).join(' ');
  return `<polyline points="${path}" fill="none" stroke="${FLOW}" stroke-width="2.5" stroke-dasharray="7 4" marker-end="url(#arrow)"/>`;
}

function label(area: Rect, lines: string[], bold = false): string {
  const { x, y } = centreOf(area);
  const lineHeight = 0.45;
  return lines
    .map((line, index) => text(x, y + (index - (lines.length - 1) / 2) * lineHeight, line, { bold }))
    .join('\n');
}

function text(x: number, y: number, content: string, options: TextOptions = {}): string {
  const { size = 12, bold = false, colour = '#222', anchor = 'middle', turned = false } = options;
  const turn = turned ? ` transform="rotate(90 ${pixelX(x)} ${pixelY(y)})"` : '';
  return `<text x="${pixelX(x)}" y="${pixelY(y)}" font-size="${size}" font-weight="${bold ? 'bold' : 'normal'}" fill="${colour}" text-anchor="${anchor}" dominant-baseline="central"${turn}>${escape(content)}</text>`;
}

function wrap(content: string, width: number): string[] {
  const longest = Math.floor((width * SCALE) / 7);
  const lines: string[] = [];
  for (const word of content.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= longest) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

const pixelX = (x: number): number => round(MARGIN.left + x * SCALE);
const pixelY = (y: number): number => round(MARGIN.top + y * SCALE);
const round = (value: number): number => Math.round(value * 100) / 100;
const escape = (content: string): string =>
  content.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
