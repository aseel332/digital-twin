import { STORE_LAYOUT } from '../layout/store-layout.ts';
import type { Sign } from '../layout/types.ts';
import { LOAD_PATTERNS, sortOf } from '../parcels/parcels.ts';
import { seededRandom } from '../random.ts';
import { drawBarcode, fill, inkOn, inside, shrink, write, type Area, type Pen } from './pen.ts';
import { SHOP_LETTERS } from './brand.ts';
import { productById } from './catalogue.ts';
import { drawColours, PICTURE } from './colour-chart.ts';
import { DRAWN_AT_PICKUP, PICKUP_PICTURES, type Draw, type Shown } from './pickup-art.ts';
import type { Panel } from './print-layout.ts';

// Everything that is written or shown in the back rooms: signs, screens, forms and labels.

const PAPER = '#f6f5ef';
const INK = '#1c1d20';
const SCREEN = '#101a2b';
const GOOD = '#3fcf7f';
const LATE = '#f2a53c';

/** Where the pictures of each thing are on its sheet. Each part has the shape of the thing that it is on. */
export const PICTURES = {
  ...PICKUP_PICTURES,
  'wall-sign': { front: { x: 0, y: 0, width: 1, height: 2 / 3 } },
  'notice-board': { front: { x: 0, y: 0, width: 1, height: 2 / 3 } },
  laptop: { screen: { x: 0, y: 0, width: 0.9, height: 0.5625 }, keys: { x: 0, y: 0.57, width: 0.55, height: 0.17 } },
  monitor: { screen: { x: 0, y: 0, width: 1, height: 0.5625 } },
  'cctv-screen': { screen: { x: 0, y: 0, width: 1, height: 0.5625 } },
  keyboard: { keys: { x: 0, y: 0, width: 1, height: 0.29 } },
  'handheld-scanner': { screen: { x: 0, y: 0, width: 0.4, height: 0.72 } },
  clipboard: { form: { x: 0, y: 0, width: 0.53, height: 0.75 } },
  'wall-clock': { face: { x: 0, y: 0, width: 0.75, height: 0.75 } },
  'punch-machine': { panel: { x: 0, y: 0, width: 1, height: 0.72 } },
  'first-aid-box': { front: { x: 0, y: 0, width: 0.75, height: 0.75 } },
  'fire-extinguisher': { label: { x: 0, y: 0, width: 0.75, height: 0.75 } },
  'waste-bin': { label: { x: 0, y: 0, width: 0.75, height: 0.75 }, body: { x: 0.8, y: 0.05, width: 0.15, height: 0.6 } },
  'flat-cartons': { board: { x: 0, y: 0, width: 1, height: 0.72 } },
} as const satisfies Record<string, Record<string, Panel>>;

export type Pictured = keyof typeof PICTURES;

/** What is on a thing that is made of many small parts. Things that show the same have the same `key`. */
export interface Picture {
  key: string;
  /** Every letter in it, to load their shapes in time. */
  text: string;
  draw: (pen: Pen, size: number) => void;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:/×+-–%₹✓()';

export function pictureOn(type: string, shown: Shown = {}): Picture | undefined {
  if (!(type in PICTURES)) return undefined;
  const { sign, order } = shown;
  const draw = DRAWN[type as Pictured];
  return {
    key: [type, sign?.title, sign?.colour, order].join(' '),
    text: `${LETTERS}${SHOP_LETTERS}${sign?.local ?? ''}${sign?.title ?? ''}`,
    draw: (pen, size) => {
      fill(pen, PAPER, { x: 0, y: 0, width: size, height: size * PICTURE.height });
      draw(pen, (panel) => areaOf(panel, size), shown);
      drawColours(pen, size);
    },
  };
}

function areaOf({ x, y, width, height }: Panel, size: number): Area {
  return { x: x * size, y: y * size, width: width * size, height: height * size };
}

const DRAWN: Record<Pictured, Draw> = {
  ...DRAWN_AT_PICKUP,
  'wall-sign': (pen, at, { sign }) => drawNotice(pen, at(PICTURES['wall-sign'].front), sign!),
  'notice-board': (pen, at) => drawBoard(pen, at(PICTURES['notice-board'].front)),
  laptop: (pen, at) => {
    drawGoodsList(pen, at(PICTURES.laptop.screen));
    drawKeys(pen, at(PICTURES.laptop.keys), 14, 5);
  },
  monitor: (pen, at) => drawDashboard(pen, at(PICTURES.monitor.screen)),
  'cctv-screen': (pen, at) => drawCameras(pen, at(PICTURES['cctv-screen'].screen)),
  keyboard: (pen, at) => drawKeys(pen, at(PICTURES.keyboard.keys), 21, 6),
  'handheld-scanner': (pen, at) => drawHandheld(pen, at(PICTURES['handheld-scanner'].screen)),
  clipboard: (pen, at) => drawForm(pen, at(PICTURES.clipboard.form)),
  'wall-clock': (pen, at) => drawClock(pen, at(PICTURES['wall-clock'].face)),
  'punch-machine': (pen, at) => drawPunchPanel(pen, at(PICTURES['punch-machine'].panel)),
  'first-aid-box': (pen, at) => drawFirstAid(pen, at(PICTURES['first-aid-box'].front)),
  'fire-extinguisher': (pen, at) => drawExtinguisherLabel(pen, at(PICTURES['fire-extinguisher'].label)),
  'waste-bin': (pen, at, { sign }) => {
    fill(pen, sign!.colour, at(PICTURE));
    drawNotice(pen, shrink(at(PICTURES['waste-bin'].label), 0.04, 0.2), sign!);
  },
  'flat-cartons': (pen, at) => drawBoards(pen, at(PICTURES['flat-cartons'].board)),
};

/** A laminated sign: large words on a colour, with the same in Hindi below. */
function drawNotice(pen: Pen, area: Area, { title, local, colour }: Sign): void {
  inside(pen, area, ({ x, y, width, height }) => {
    fill(pen, PAPER, area);
    const band = { x: x + width * 0.03, y: y + height * 0.045, width: width * 0.94, height: height * 0.6 };
    fill(pen, colour, band);
    write(pen, title, shrink(band, 0.06, 0.1), { colour: inkOn(colour), weight: 800, lines: 2 });
    write(pen, local!, { x: x + width * 0.08, y: y + height * 0.68, width: width * 0.84, height: height * 0.26 }, { colour: INK, weight: 700 });
  });
}

/** What the truck should have brought, and what has been counted so far. */
function drawGoodsList(pen: Pen, area: Area): void {
  inside(pen, area, ({ x, y, width, height }) => {
    fill(pen, PAPER, area);
    const line = height / 13;
    fill(pen, '#1f4e8c', { x, y, width, height: line * 1.6 });
    write(pen, 'GOODS RECEIVED: TRUCK 1', { x: x + width * 0.03, y: y + line * 0.2, width: width * 0.6, height: line * 1.2 }, { colour: '#ffffff', weight: 800 });
    const wanted = Object.entries(LOAD_PATTERNS.mixed?.parcels ?? {}).slice(0, 10);
    wanted.forEach(([sort, count], row) => {
      const top = y + line * (2 + row * 1.08);
      const { product, holds } = sortOf(sort);
      const own = product ?? holds?.product;
      const name = own ? `${productById(own).name}, ${productById(own).net}` : sort.replaceAll('-', ' ');
      const done = row < 6;
      fill(pen, row % 2 ? '#e8edf3' : '#f8f9fb', { x, y: top, width, height: line * 1.08 });
      write(pen, name.length > 34 ? `${name.slice(0, 33)}.` : name, { x: x + width * 0.03, y: top, width: width * 0.62 * Math.min(1, name.length / 26), height: line }, { colour: INK, weight: 700 });
      write(pen, `${done ? count : 0} / ${count}`, { x: x + width * 0.68, y: top, width: width * 0.14, height: line }, { colour: INK, weight: 700, align: 'right' });
      fill(pen, done ? GOOD : LATE, { x: x + width * 0.87, y: top + line * 0.24, width: width * 0.08, height: line * 0.6 });
    });
  });
}

function drawKeys(pen: Pen, area: Area, columns: number, rows: number): void {
  inside(pen, area, ({ x, y, width, height }) => {
    fill(pen, '#1a1b1e', area);
    const [wide, high] = [width / columns, height / rows];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const space = row === rows - 1 && column > 3 && column < 9;
        fill(pen, '#33353a', { x: x + (column + 0.1) * wide, y: y + (row + 0.12) * high, width: wide * (space ? 1.05 : 0.8), height: high * 0.76 });
      }
    }
  });
}

/** What the store manager watches: how many orders there are, and how quickly they go out. */
function drawDashboard(pen: Pen, area: Area): void {
  inside(pen, area, ({ x, y, width, height }) => {
    fill(pen, SCREEN, area);
    const white = { colour: '#e9eef6', weight: 800 } as const;
    write(pen, 'STORE TODAY', { x: x + width * 0.03, y: y + height * 0.03, width: width * 0.3, height: height * 0.09 }, white);
    const facts = [['Orders', '1,284', GOOD], ['Picking', '1:52', GOOD], ['Packed late', '14', LATE], ['Riders waiting', '6', GOOD]] as const;
    facts.forEach(([name, value, colour], i) => {
      const card = { x: x + width * (0.03 + i * 0.24), y: y + height * 0.16, width: width * 0.22, height: height * 0.28 };
      fill(pen, '#1b2a44', card);
      write(pen, name, { x: card.x + card.width * 0.08, y: card.y + card.height * 0.06, width: card.width * 0.84, height: card.height * 0.26 }, { ...white, weight: 700 });
      write(pen, value, { x: card.x + card.width * 0.08, y: card.y + card.height * 0.36, width: card.width * 0.84, height: card.height * 0.56 }, { colour, weight: 800 });
    });
    // Orders in each hour: people order most in the morning and in the evening.
    const hours = [18, 31, 62, 88, 97, 74, 66, 70, 58, 52, 61, 90, 118, 132, 121, 76];
    hours.forEach((orders, i) => {
      const tall = (height * 0.42 * orders) / 132;
      fill(pen, i === hours.length - 1 ? LATE : '#4d8fe0', { x: x + width * (0.04 + i * 0.058), y: y + height * 0.94 - tall, width: width * 0.042, height: tall });
    });
    fill(pen, '#8ea2c0', { x: x + width * 0.03, y: y + height * 0.94, width: width * 0.94, height: Math.max(1, height * 0.006) });
  });
}

/** All the cameras of the store on one screen, each a grey picture of an aisle or of the open air. The last place is empty. */
function drawCameras(pen: Pen, area: Area): void {
  inside(pen, area, ({ x, y, width, height }) => {
    fill(pen, '#000000', area);
    const { size, fittings } = STORE_LAYOUT;
    const rows = Math.ceil(fittings.cctv.length / 3);
    fittings.cctv.forEach((camera, i) => {
      const outdoors = camera.x < 0 || camera.x > size.width;
      const [wide, high] = [width / 3, height / rows];
      const view = shrink({ x: x + (i % 3) * wide, y: y + Math.floor(i / 3) * high, width: wide, height: high }, 0.012, 0.012);
      inside(pen, view, () => {
        const [left, top, right, bottom] = [view.x, view.y, view.x + view.width, view.y + view.height];
        const far = { x: left + view.width * (0.4 + 0.2 * ((i * 0.37) % 1)), y: top + view.height * 0.4 };
        const shape = (shade: string, ...points: [number, number][]): void => {
          pen.fillStyle = shade;
          pen.beginPath();
          points.forEach(([px, py], j) => (j === 0 ? pen.moveTo(px, py) : pen.lineTo(px, py)));
          pen.fill();
        };
        const half = { x: view.width * 0.07, y: view.height * 0.07 };
        fill(pen, outdoors ? '#d3d7d8' : '#7d8183', view);
        shape('#a7aaa9', [left, bottom], [right, bottom], [far.x + half.x, far.y + half.y], [far.x - half.x, far.y + half.y]);
        for (const [edge, side] of [[left, -1], [right, 1]] as const) {
          shape(outdoors ? '#85898a' : '#54585c', [edge, top + (outdoors ? view.height * 0.25 : 0)], [edge, bottom], [far.x + side * half.x, far.y + half.y], [far.x + side * half.x, far.y - half.y]);
          if (outdoors) continue;
          for (let shelf = 1; shelf < 5; shelf++) {
            const share = shelf / 5;
            const [near, away] = [top + view.height * share, far.y - half.y + 2 * half.y * share];
            shape(shelf % 2 ? '#8f9294' : '#777b7e', [edge, near], [edge, near + view.height * 0.06], [far.x + side * half.x, away + 1], [far.x + side * half.x, away]);
          }
        }
        fill(pen, '#c9cccc', { x: far.x - half.x, y: far.y - half.y, width: half.x * 2, height: half.y * 2 });
        write(pen, `${camera.name.toUpperCase()} 18:42`, { x: left + view.width * 0.04, y: top + view.height * 0.04, width: view.width * 0.5, height: view.height * 0.12 }, { colour: '#ffffff', weight: 700 });
      });
    });
  });
}

/** The next parcel to scan. */
function drawHandheld(pen: Pen, area: Area): void {
  inside(pen, area, ({ x, y, width, height }) => {
    fill(pen, PAPER, area);
    fill(pen, '#1f4e8c', { x, y, width, height: height * 0.14 });
    write(pen, 'SCAN PARCEL', { x: x + width * 0.08, y: y + height * 0.03, width: width * 0.84, height: height * 0.08 }, { colour: '#ffffff', weight: 800 });
    drawBarcode(pen, productById(sortOf('rice-sack').product!).barcode, { x: x + width * 0.06, y: y + height * 0.2, width: width * 0.88, height: height * 0.24 });
    write(pen, '42 of 98', { x: x + width * 0.12, y: y + height * 0.48, width: width * 0.76, height: height * 0.16 }, { colour: INK, weight: 800 });
    fill(pen, GOOD, { x: x + width * 0.08, y: y + height * 0.72, width: width * 0.84, height: height * 0.18 });
    write(pen, 'ACCEPT', { x: x + width * 0.2, y: y + height * 0.75, width: width * 0.6, height: height * 0.12 }, { colour: '#0c2a18', weight: 800 });
  });
}

/** A form about damaged goods, partly filled in with a pen. */
function drawForm(pen: Pen, area: Area): void {
  inside(pen, area, ({ x, y, width, height }) => {
    fill(pen, PAPER, area);
    write(pen, 'DAMAGED AND EXPIRED GOODS', { x: x + width * 0.08, y: y + height * 0.05, width: width * 0.84, height: height * 0.05 }, { colour: INK, weight: 800 });
    const rows = 14;
    const line = Math.max(1, height * 0.0025);
    const top = y + height * 0.14;
    const step = (height * 0.76) / rows;
    for (let i = 0; i <= rows; i++) fill(pen, '#6d7178', { x: x + width * 0.06, y: top + i * step, width: width * 0.88, height: line });
    for (const at of [0.06, 0.5, 0.66, 0.94]) fill(pen, '#6d7178', { x: x + width * at, y: top, width: line, height: step * rows });
    ['Item', 'Count', 'Reason'].forEach((name, i) => write(pen, name, { x: x + width * [0.08, 0.51, 0.68][i]!, y: top + step * 0.1, width: width * 0.14, height: step * 0.8 }, { colour: INK, weight: 700 }));
    const written = [['Curd cups', '4', 'leaking'], ['Atta 10 kg', '1', 'torn'], ['Cola', '2', 'dented'], ['Bread', '6', 'expired'], ['Eggs', '1', 'broken']];
    written.forEach((words, row) => words.forEach((word, i) =>
      write(pen, word, { x: x + width * [0.08, 0.54, 0.69][i]!, y: top + step * (row + 1.05), width: width * [0.36, 0.08, 0.22][i]!, height: step * 0.9 }, { colour: '#1f3f9b', weight: 700, by: 'marker' }),
    ));
  });
}

/** Papers under a frame: who works when, the rules, and two notices. */
function drawBoard(pen: Pen, area: Area): void {
  inside(pen, area, ({ x, y, width, height }) => {
    fill(pen, '#2e6a4b', area);
    const random = seededRandom('notice board');
    const paper = (left: number, top: number, wide: number, high: number, colour: string, draw: (page: Area) => void): void => {
      const page = { x: -(wide * width) / 2, y: -(high * height) / 2, width: wide * width, height: high * height };
      pen.save();
      pen.translate(x + (left + wide / 2) * width, y + (top + high / 2) * height);
      pen.rotate((random() - 0.5) * 0.06);
      fill(pen, colour, page);
      draw(page);
      pen.fillStyle = '#c4302b';
      pen.beginPath();
      pen.arc(0, page.y + page.height * 0.04, width * 0.008, 0, 2 * Math.PI);
      pen.fill();
      pen.restore();
    };
    const heading = (page: Area, title: string, colour = INK): void =>
      write(pen, title, { x: page.x + page.width * 0.08, y: page.y + page.height * 0.08, width: page.width * 0.84, height: page.height * 0.14 }, { colour, weight: 800 });
    paper(0.04, 0.07, 0.34, 0.84, PAPER, (page) => {
      heading(page, 'SHIFTS THIS WEEK');
      const [columns, rows] = [8, 9];
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const shift = column === 0 ? '#d7dbe0' : ['#ffe08a', '#a9d8f5', '#c9c2ee', '#f1f1ec'][Math.floor(random() * 4)]!;
          fill(pen, row === 0 ? '#b9c0c8' : shift, {
            ...{ x: page.x + page.width * (0.06 + column * 0.11), y: page.y + page.height * (0.27 + row * 0.075) },
            ...{ width: page.width * 0.1, height: page.height * 0.064 },
          });
        }
      }
    });
    paper(0.42, 0.08, 0.25, 0.5, '#fff3a8', (page) => {
      heading(page, 'LIFT SAFELY', '#a52019');
      ['Bend your knees', 'Two people over 25 kg', 'Never climb on racks'].forEach((rule, i) =>
        write(pen, rule, { x: page.x + page.width * 0.08, y: page.y + page.height * (0.34 + i * 0.19), width: page.width * 0.84, height: page.height * 0.13 }, { colour: INK, weight: 700 }));
    });
    paper(0.71, 0.06, 0.25, 0.42, '#d9f0dd', (page) => {
      heading(page, 'WASH YOUR HANDS', '#1c6b38');
      write(pen, 'before you touch food', { x: page.x + page.width * 0.1, y: page.y + page.height * 0.45, width: page.width * 0.8, height: page.height * 0.2 }, { colour: INK, weight: 700 });
    });
    paper(0.42, 0.64, 0.25, 0.28, PAPER, (page) => write(pen, 'Team dinner Friday 9:30', shrink(page, 0.1, 0.24), { colour: '#1f3f9b', weight: 700, by: 'marker', lines: 2 }));
    paper(0.71, 0.55, 0.25, 0.37, PAPER, (page) => {
      heading(page, 'OLDEST OUT FIRST');
      write(pen, 'Check every date', { x: page.x + page.width * 0.1, y: page.y + page.height * 0.45, width: page.width * 0.8, height: page.height * 0.24 }, { colour: INK, weight: 700 });
    });
  });
}

function drawClock(pen: Pen, { x, y, width }: Area): void {
  const [middleX, middleY, radius] = [x + width / 2, y + width / 2, width / 2];
  fill(pen, '#fbfaf6', { x, y, width, height: width });
  const hand = (turn: number, from: number, to: number, thick: number, colour: string): void => {
    pen.strokeStyle = colour;
    pen.lineWidth = thick * radius;
    pen.beginPath();
    pen.moveTo(middleX + Math.sin(turn) * radius * from, middleY - Math.cos(turn) * radius * from);
    pen.lineTo(middleX + Math.sin(turn) * radius * to, middleY - Math.cos(turn) * radius * to);
    pen.stroke();
  };
  for (let minute = 0; minute < 60; minute++) hand((minute / 30) * Math.PI, minute % 5 ? 0.88 : 0.82, 0.93, minute % 5 ? 0.012 : 0.03, INK);
  for (let hour = 1; hour <= 12; hour++) {
    const turn = (hour / 6) * Math.PI;
    const side = radius * 0.24;
    write(pen, String(hour), { x: middleX + Math.sin(turn) * radius * 0.67 - side / 2, y: middleY - Math.cos(turn) * radius * 0.67 - side / 2, width: side, height: side }, { colour: INK, weight: 800 });
  }
  // Eighteen minutes to seven, the same as on the camera pictures.
  const time = 6 + 42 / 60;
  hand((time / 6) * Math.PI, -0.1, 0.48, 0.06, INK);
  hand((42 / 30) * Math.PI, -0.1, 0.74, 0.045, INK);
  hand((8 / 30) * Math.PI, -0.18, 0.8, 0.016, '#c4302b');
}

/** Staff put a finger on it when they come and go. */
function drawPunchPanel(pen: Pen, area: Area): void {
  inside(pen, area, ({ x, y, width, height }) => {
    fill(pen, '#24272c', area);
    const screen = { x: x + width * 0.07, y: y + height * 0.12, width: width * 0.4, height: height * 0.46 };
    fill(pen, '#2b6fd0', screen);
    write(pen, '18:42', shrink({ ...screen, height: screen.height * 0.65 }, 0.1, 0.08), { colour: '#ffffff', weight: 800 });
    write(pen, 'Place finger', { x: screen.x + screen.width * 0.1, y: screen.y + screen.height * 0.66, width: screen.width * 0.8, height: screen.height * 0.24 }, { colour: '#ffffff', weight: 700 });
    for (let key = 0; key < 12; key++) {
      const button = { x: x + width * (0.52 + (key % 3) * 0.09), y: y + height * (0.12 + Math.floor(key / 3) * 0.2), width: width * 0.075, height: height * 0.16 };
      fill(pen, '#d9dcdf', button);
      write(pen, '123456789.0-'[key]!, shrink(button, 0.2, 0.1), { colour: INK, weight: 800 });
    }
    fill(pen, '#0c2a18', { x: x + width * 0.82, y: y + height * 0.3, width: width * 0.13, height: height * 0.36 });
    fill(pen, GOOD, { x: x + width * 0.835, y: y + height * 0.33, width: width * 0.1, height: height * 0.3 });
  });
}

/** The cross on first-aid boxes is green. A red one belongs to the Red Cross. */
function drawFirstAid(pen: Pen, area: Area): void {
  const { x, y, width, height } = area;
  fill(pen, '#f1f2ef', area);
  for (const [wide, high] of [[0.5, 0.17], [0.17, 0.5]] as const) {
    fill(pen, '#13864a', { x: x + width * (0.5 - wide / 2), y: y + height * (0.42 - high / 2), width: width * wide, height: height * high });
  }
  write(pen, 'FIRST AID', { x: x + width * 0.14, y: y + height * 0.76, width: width * 0.72, height: height * 0.16 }, { colour: '#13864a', weight: 800 });
}

function drawExtinguisherLabel(pen: Pen, area: Area): void {
  const { x, y, width, height } = area;
  fill(pen, '#f4f2ea', area);
  fill(pen, '#1f4e8c', { x, y, width, height: height * 0.22 });
  write(pen, 'ABC POWDER 6 kg', { x: x + width * 0.06, y: y + height * 0.04, width: width * 0.88, height: height * 0.14 }, { colour: '#ffffff', weight: 800 });
  ['1. Pull the pin', '2. Aim at the base', '3. Squeeze', '4. Sweep'].forEach((step, i) =>
    write(pen, step, { x: x + width * 0.08, y: y + height * (0.28 + i * 0.16), width: width * 0.84 * Math.min(1, step.length / 18), height: height * 0.13 }, { colour: INK, weight: 700 }));
}

/** Cartons that were cut open and laid flat, with what is left of their print. */
function drawBoards(pen: Pen, area: Area): void {
  inside(pen, area, ({ x, y, width, height }) => {
    fill(pen, '#c4a57c', area);
    const random = seededRandom('boards');
    for (let i = 0; i < 400; i++) {
      fill(pen, random() < 0.5 ? 'rgb(60 35 10 / 10%)' : 'rgb(255 235 200 / 12%)', { x: x + random() * width, y: y + random() * height, width: width * 0.03 * random(), height: 1 });
    }
    for (const fold of [0.27, 0.73]) fill(pen, 'rgb(60 35 10 / 35%)', { x, y: y + height * fold, width, height: Math.max(1, height / 160) });
    for (const fold of [0.31, 0.55, 0.86]) fill(pen, 'rgb(60 35 10 / 35%)', { x: x + width * fold, y, width: Math.max(1, width / 260), height });
    write(pen, 'THIS SIDE UP', { x: x + width * 0.34, y: y + height * 0.38, width: width * 0.18, height: height * 0.12 }, { colour: '#3b2a1c', weight: 800 });
    write(pen, 'FRAGILE', { x: x + width * 0.6, y: y + height * 0.4, width: width * 0.2, height: height * 0.16 }, { colour: '#3b2a1c', weight: 800 });
  });
}
