import type { Picture } from './types.ts';

type Draw = (pen: CanvasRenderingContext2D, colour: string) => void;

const TAU = 2 * Math.PI;

/** Simple drawings for the fronts of packs. Each fills a square from -1 to 1. */
const DRAWINGS: Record<Picture['kind'], { colour: string; draw: Draw }> = {
  cup: { colour: '#fffaf0', draw: drawCup },
  leaf: { colour: '#4f9d3a', draw: drawLeaves },
  biscuit: { colour: '#d99a4e', draw: drawBiscuits },
  grain: { colour: '#dca22e', draw: drawGrain },
  chilli: { colour: '#d11f1f', draw: drawChillies },
  drop: { colour: '#f2b632', draw: drawDrop },
  fruit: { colour: '#f28a1a', draw: drawFruit },
  bowl: { colour: '#fffaf0', draw: drawBowl },
  bubbles: { colour: '#dff3ff', draw: drawBubbles },
  flower: { colour: '#f4b93e', draw: drawFlower },
  coil: { colour: '#2f9e5a', draw: drawCoil },
  sun: { colour: '#ffc82e', draw: drawSun },
  bean: { colour: '#9c2f22', draw: drawBeans },
  bread: { colour: '#e2a75a', draw: drawBread },
  chocolate: { colour: '#5a2f1b', draw: drawChocolate },
  heart: { colour: '#ff5c8a', draw: drawHeart },
  paw: { colour: '#fff6e6', draw: drawPaw },
  bolt: { colour: '#ffd23f', draw: drawBolt },
  cheese: { colour: '#ffc93c', draw: drawCheese },
  cone: { colour: '#fff1c9', draw: drawCone },
  fries: { colour: '#f7cf5e', draw: drawFries },
};

/** Draws a picture with its middle at x, y. */
export function drawPicture(
  pen: CanvasRenderingContext2D,
  { kind, colour }: Picture,
  x: number,
  y: number,
  size: number,
): void {
  pen.save();
  pen.translate(x, y);
  pen.scale(size / 2, size / 2);
  pen.lineCap = pen.lineJoin = 'round';
  const drawing = DRAWINGS[kind];
  drawing.draw(pen, colour ?? drawing.colour);
  pen.restore();
}

function disc(pen: CanvasRenderingContext2D, x: number, y: number, radius: number, colour: string): void {
  oval(pen, x, y, radius, radius, colour);
}

function oval(
  pen: CanvasRenderingContext2D,
  x: number,
  y: number,
  across: number,
  down: number,
  colour: string,
  turn = 0,
): void {
  pen.fillStyle = colour;
  pen.beginPath();
  pen.ellipse(x, y, across, down, turn, 0, TAU);
  pen.fill();
}

function line(pen: CanvasRenderingContext2D, colour: string, width: number, trace: () => void): void {
  pen.strokeStyle = colour;
  pen.lineWidth = width;
  pen.beginPath();
  trace();
  pen.stroke();
}

function leaf(pen: CanvasRenderingContext2D, x: number, y: number, length: number, turn: number, colour: string): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(turn);
  pen.fillStyle = colour;
  pen.beginPath();
  pen.moveTo(0, 0);
  pen.quadraticCurveTo(length * 0.45, -length * 0.5, length, 0);
  pen.quadraticCurveTo(length * 0.45, length * 0.5, 0, 0);
  pen.fill();
  line(pen, 'rgb(255 255 255 / 55%)', 0.035, () => {
    pen.moveTo(length * 0.08, 0);
    pen.lineTo(length * 0.85, 0);
  });
  pen.restore();
}

function steam(pen: CanvasRenderingContext2D, y: number): void {
  for (const x of [-0.3, 0, 0.3]) {
    line(pen, 'rgb(255 255 255 / 75%)', 0.07, () => {
      pen.moveTo(x, y);
      pen.bezierCurveTo(x + 0.18, y - 0.15, x - 0.18, y - 0.3, x, y - 0.45);
    });
  }
}

function drawCup(pen: CanvasRenderingContext2D, colour: string): void {
  steam(pen, -0.4);
  oval(pen, 0, 0.82, 0.85, 0.13, 'rgb(0 0 0 / 20%)');
  oval(pen, 0, 0.76, 0.85, 0.13, colour);
  line(pen, colour, 0.12, () => pen.arc(0.62, 0.12, 0.22, -1.3, 1.5));
  pen.fillStyle = colour;
  pen.beginPath();
  pen.moveTo(-0.62, -0.25);
  pen.bezierCurveTo(-0.6, 0.5, -0.4, 0.72, 0, 0.72);
  pen.bezierCurveTo(0.4, 0.72, 0.6, 0.5, 0.62, -0.25);
  pen.fill();
  oval(pen, 0, -0.25, 0.62, 0.15, colour);
  oval(pen, 0, -0.24, 0.54, 0.11, '#a4571d');
}

function drawLeaves(pen: CanvasRenderingContext2D, colour: string): void {
  leaf(pen, 0, 0.75, 1.15, -2.45, colour);
  leaf(pen, 0, 0.75, 1.15, -0.7, colour);
  leaf(pen, 0, 0.8, 1.6, -Math.PI / 2, '#6fbf4a');
}

function drawBiscuits(pen: CanvasRenderingContext2D, colour: string): void {
  for (const [x, y] of [[-0.35, -0.3], [0.32, 0.28]] as const) {
    disc(pen, x + 0.03, y + 0.05, 0.6, 'rgb(0 0 0 / 22%)');
    for (let i = 0; i < 16; i++) {
      const angle = (i * TAU) / 16;
      disc(pen, x + 0.53 * Math.cos(angle), y + 0.53 * Math.sin(angle), 0.1, colour);
    }
    disc(pen, x, y, 0.55, colour);
    line(pen, 'rgb(110 60 15 / 45%)', 0.03, () => pen.arc(x, y, 0.42, 0, TAU));
    for (let i = 0; i < 7; i++) {
      const [radius, angle] = i === 6 ? [0, 0] : [0.24, (i * TAU) / 6];
      disc(pen, x + radius * Math.cos(angle), y + radius * Math.sin(angle), 0.045, '#8a5220');
    }
  }
}

function drawGrain(pen: CanvasRenderingContext2D, colour: string): void {
  for (const lean of [-0.38, 0.38, 0]) {
    pen.save();
    pen.translate(0, 0.95);
    pen.rotate(lean);
    line(pen, '#a8791a', 0.05, () => {
      pen.moveTo(0, 0);
      pen.lineTo(0, -1.6);
    });
    for (let i = 0; i < 5; i++) {
      const y = -0.72 - i * 0.22;
      oval(pen, -0.12, y, 0.075, 0.16, colour, -0.5);
      oval(pen, 0.12, y, 0.075, 0.16, colour, 0.5);
    }
    oval(pen, 0, -1.78, 0.07, 0.15, colour);
    pen.restore();
  }
}

function drawChillies(pen: CanvasRenderingContext2D, colour: string): void {
  for (const [x, turn] of [[-0.28, 0.35], [0.3, -0.25]] as const) {
    pen.save();
    pen.translate(x, 0);
    pen.rotate(turn);
    pen.fillStyle = colour;
    pen.beginPath();
    pen.moveTo(-0.17, -0.55);
    pen.bezierCurveTo(-0.3, 0.1, -0.12, 0.6, 0.22, 0.9);
    pen.bezierCurveTo(0.12, 0.5, 0.26, 0.05, 0.17, -0.55);
    pen.fill();
    line(pen, 'rgb(255 255 255 / 55%)', 0.05, () => {
      pen.moveTo(-0.08, -0.4);
      pen.quadraticCurveTo(-0.14, 0.05, -0.03, 0.4);
    });
    oval(pen, 0, -0.56, 0.2, 0.09, '#3d8b2f');
    line(pen, '#3d8b2f', 0.08, () => {
      pen.moveTo(0, -0.6);
      pen.quadraticCurveTo(0, -0.8, 0.14, -0.9);
    });
    pen.restore();
  }
}

function drawDrop(pen: CanvasRenderingContext2D, colour: string): void {
  pen.fillStyle = colour;
  pen.beginPath();
  pen.moveTo(0, -0.95);
  pen.bezierCurveTo(0.25, -0.4, 0.65, -0.05, 0.65, 0.35);
  pen.arc(0, 0.32, 0.65, 0.05, Math.PI - 0.05);
  pen.bezierCurveTo(-0.65, -0.05, -0.25, -0.4, 0, -0.95);
  pen.fill();
  line(pen, 'rgb(255 255 255 / 80%)', 0.09, () => pen.arc(0, 0.32, 0.45, 1.9, 2.9));
}

function drawFruit(pen: CanvasRenderingContext2D, colour: string): void {
  leaf(pen, 0.05, -0.55, 0.6, -0.5, '#3d8b2f');
  disc(pen, -0.08, 0.15, 0.72, colour);
  oval(pen, -0.34, -0.12, 0.17, 0.11, 'rgb(255 255 255 / 55%)', -0.7);
  disc(pen, 0.45, 0.5, 0.44, '#fff6dc');
  disc(pen, 0.45, 0.5, 0.37, colour);
  for (let i = 0; i < 8; i++) {
    line(pen, '#fff6dc', 0.045, () => {
      pen.moveTo(0.45, 0.5);
      pen.lineTo(0.45 + 0.36 * Math.cos((i * TAU) / 8), 0.5 + 0.36 * Math.sin((i * TAU) / 8));
    });
  }
}

function drawBowl(pen: CanvasRenderingContext2D, colour: string): void {
  steam(pen, -0.45);
  oval(pen, 0, 0.05, 0.75, 0.42, '#e3973a');
  for (const [x, y] of [[-0.4, -0.12], [-0.08, -0.24], [0.28, -0.16], [0.5, 0]] as const) {
    disc(pen, x, y, 0.13, '#b5541c');
    disc(pen, x + 0.14, y + 0.08, 0.06, '#4f9d3a');
  }
  pen.fillStyle = colour;
  pen.beginPath();
  pen.moveTo(-0.9, 0.08);
  pen.bezierCurveTo(-0.8, 0.65, -0.45, 0.88, 0, 0.88);
  pen.bezierCurveTo(0.45, 0.88, 0.8, 0.65, 0.9, 0.08);
  pen.fill();
  line(pen, 'rgb(0 0 0 / 18%)', 0.05, () => {
    pen.moveTo(-0.72, 0.36);
    pen.bezierCurveTo(-0.3, 0.52, 0.3, 0.52, 0.72, 0.36);
  });
}

function drawBubbles(pen: CanvasRenderingContext2D, colour: string): void {
  const bubbles = [
    [-0.35, 0.3, 0.5],
    [0.42, -0.1, 0.4],
    [-0.25, -0.55, 0.28],
    [0.3, 0.68, 0.24],
    [0.15, -0.8, 0.14],
    [-0.85, -0.25, 0.13],
    [0.86, 0.5, 0.14],
  ];
  for (const [x, y, radius] of bubbles as [number, number, number][]) {
    pen.globalAlpha = 0.55;
    disc(pen, x, y, radius, colour);
    pen.globalAlpha = 1;
    line(pen, '#ffffff', 0.045, () => pen.arc(x, y, radius, 0, TAU));
    line(pen, '#ffffff', 0.07, () => pen.arc(x, y, radius * 0.68, 3.5, 4.4));
  }
}

function drawFlower(pen: CanvasRenderingContext2D, colour: string): void {
  for (const [count, length, shade] of [[8, 0.92, 1], [8, 0.64, 0.82]] as const) {
    for (let i = 0; i < count; i++) {
      pen.save();
      pen.rotate(((i + (shade < 1 ? 0.5 : 0)) * TAU) / count);
      oval(pen, length * 0.6, 0, length * 0.42, length * 0.21, colour);
      if (shade < 1) oval(pen, length * 0.6, 0, length * 0.42, length * 0.21, 'rgb(0 0 0 / 14%)');
      pen.restore();
    }
  }
  disc(pen, 0, 0, 0.22, '#8a4b12');
  disc(pen, 0, 0, 0.13, '#f7d774');
}

function drawCoil(pen: CanvasRenderingContext2D, colour: string): void {
  line(pen, colour, 0.15, () => {
    for (let i = 0; i <= 120; i++) {
      const angle = (i / 120) * 3 * TAU;
      const radius = 0.1 + (0.78 * i) / 120;
      pen.lineTo(radius * Math.cos(angle), radius * Math.sin(angle));
    }
  });
  disc(pen, 0.88, 0, 0.09, '#ff6a2b');
}

function drawSun(pen: CanvasRenderingContext2D, colour: string): void {
  pen.fillStyle = colour;
  for (let i = 0; i < 12; i++) {
    pen.save();
    pen.rotate((i * TAU) / 12);
    pen.beginPath();
    pen.moveTo(0.55, -0.13);
    pen.lineTo(0.96, 0);
    pen.lineTo(0.55, 0.13);
    pen.fill();
    pen.restore();
  }
  disc(pen, 0, 0, 0.5, colour);
  oval(pen, -0.16, -0.18, 0.15, 0.1, 'rgb(255 255 255 / 60%)', -0.7);
}

function drawBeans(pen: CanvasRenderingContext2D, colour: string): void {
  for (const [x, y, turn] of [[-0.42, 0.05, 0.5], [0.4, -0.25, -0.6], [0.2, 0.55, 0.15]] as const) {
    pen.save();
    pen.translate(x, y);
    pen.rotate(turn);
    pen.fillStyle = colour;
    pen.beginPath();
    pen.moveTo(-0.42, 0);
    pen.bezierCurveTo(-0.5, -0.45, 0.5, -0.45, 0.42, 0);
    pen.bezierCurveTo(0.38, 0.35, 0.16, 0.3, 0, 0.14);
    pen.bezierCurveTo(-0.16, 0.3, -0.38, 0.35, -0.42, 0);
    pen.fill();
    oval(pen, -0.12, -0.19, 0.16, 0.06, 'rgb(255 255 255 / 50%)');
    pen.restore();
  }
}

/** One slice, with a darker crust around it. */
function drawBread(pen: CanvasRenderingContext2D, colour: string): void {
  const slice = (scale: number, shade: string): void => {
    pen.save();
    pen.scale(scale, scale);
    pen.fillStyle = shade;
    pen.beginPath();
    pen.moveTo(-0.62, 0.8);
    pen.lineTo(-0.62, -0.1);
    pen.bezierCurveTo(-1.05, -0.35, -0.75, -0.85, 0, -0.85);
    pen.bezierCurveTo(0.75, -0.85, 1.05, -0.35, 0.62, -0.1);
    pen.lineTo(0.62, 0.8);
    pen.fill();
    pen.restore();
  };
  slice(1, '#9a5a22');
  slice(0.86, colour);
  slice(0.76, '#fbe6bd');
  for (const [x, y] of [[-0.3, -0.35], [0.15, -0.1], [-0.1, 0.3], [0.35, 0.4], [0.35, -0.42]] as const) {
    oval(pen, x, y, 0.06, 0.035, 'rgb(150 95 40 / 45%)');
  }
}

/** Two rows of pieces, with light on their upper edges. */
function drawChocolate(pen: CanvasRenderingContext2D, colour: string): void {
  pen.rotate(-0.18);
  for (const x of [-0.72, -0.24, 0.24, 0.72]) {
    for (const y of [-0.3, 0.3]) {
      const [left, top] = [x - 0.22, y - 0.27];
      pen.fillStyle = colour;
      pen.fillRect(left, top, 0.44, 0.54);
      pen.fillStyle = 'rgb(255 255 255 / 22%)';
      pen.fillRect(left, top, 0.44, 0.06);
      pen.fillRect(left, top, 0.05, 0.54);
      pen.fillStyle = 'rgb(0 0 0 / 25%)';
      pen.fillRect(left, top + 0.48, 0.44, 0.06);
    }
  }
}

function drawHeart(pen: CanvasRenderingContext2D, colour: string): void {
  pen.fillStyle = colour;
  pen.beginPath();
  pen.moveTo(0, 0.85);
  pen.bezierCurveTo(-1.35, -0.1, -0.75, -1.05, 0, -0.4);
  pen.bezierCurveTo(0.75, -1.05, 1.35, -0.1, 0, 0.85);
  pen.fill();
  oval(pen, -0.42, -0.32, 0.17, 0.1, 'rgb(255 255 255 / 55%)', -0.7);
}

function drawPaw(pen: CanvasRenderingContext2D, colour: string): void {
  oval(pen, 0, 0.38, 0.52, 0.42, colour);
  for (const [x, y, turn] of [[-0.68, -0.08, -0.4], [-0.26, -0.5, -0.12], [0.26, -0.5, 0.12], [0.68, -0.08, 0.4]] as const) {
    oval(pen, x, y, 0.19, 0.27, colour, turn);
  }
}

function drawBolt(pen: CanvasRenderingContext2D, colour: string): void {
  pen.fillStyle = colour;
  pen.beginPath();
  for (const [x, y] of [[0.2, -0.95], [-0.55, 0.12], [-0.06, 0.12], [-0.2, 0.95], [0.55, -0.2], [0.06, -0.2]] as const) pen.lineTo(x, y);
  pen.fill();
}

/** A wedge with holes in it. */
function drawCheese(pen: CanvasRenderingContext2D, colour: string): void {
  pen.fillStyle = colour;
  pen.beginPath();
  pen.moveTo(-0.9, 0.1);
  pen.lineTo(0.55, -0.6);
  pen.quadraticCurveTo(0.9, -0.45, 0.9, 0.1);
  pen.fill();
  pen.fillRect(-0.9, 0.1, 1.8, 0.6);
  pen.fillStyle = 'rgb(150 80 0 / 20%)';
  pen.fillRect(-0.9, 0.1, 1.8, 0.6);
  for (const [x, y, radius] of [[-0.5, 0.42, 0.14], [0.05, 0.3, 0.1], [0.5, 0.48, 0.15], [0.35, -0.2, 0.1]] as const) {
    disc(pen, x, y, radius, 'rgb(120 65 0 / 45%)');
  }
}

/** Two scoops of ice cream in a wafer cone. */
function drawCone(pen: CanvasRenderingContext2D, colour: string): void {
  pen.fillStyle = '#d9964a';
  pen.beginPath();
  pen.moveTo(-0.42, 0.02);
  pen.lineTo(0.42, 0.02);
  pen.lineTo(0, 0.98);
  pen.fill();
  for (const lean of [-1, 1]) {
    for (const start of [-0.25, 0, 0.25]) {
      line(pen, 'rgb(110 60 15 / 45%)', 0.035, () => {
        pen.moveTo(start - lean * 0.1, 0.05);
        pen.lineTo(start * 0.4 + lean * 0.1, 0.55);
      });
    }
  }
  disc(pen, -0.05, -0.5, 0.36, colour);
  disc(pen, 0, -0.12, 0.47, colour);
  oval(pen, -0.2, -0.62, 0.1, 0.06, 'rgb(255 255 255 / 75%)', -0.6);
  disc(pen, 0.08, -0.86, 0.12, '#c8202f');
}

/** Fried potato sticks in a paper cup. */
function drawFries(pen: CanvasRenderingContext2D, colour: string): void {
  for (const [x, top, lean] of [[-0.42, -0.6, -0.16], [-0.22, -0.88, -0.07], [0, -0.74, 0.02], [0.2, -0.92, 0.07], [0.42, -0.62, 0.17]] as const) {
    pen.save();
    pen.translate(x, 0.2);
    pen.rotate(lean);
    pen.fillStyle = colour;
    pen.fillRect(-0.09, top - 0.2, 0.18, 0.4 - top);
    pen.fillStyle = 'rgb(150 85 0 / 25%)';
    pen.fillRect(0.03, top - 0.2, 0.06, 0.4 - top);
    pen.restore();
  }
  pen.fillStyle = '#d8232a';
  pen.beginPath();
  pen.moveTo(-0.66, -0.12);
  pen.quadraticCurveTo(0, 0.22, 0.66, -0.12);
  pen.lineTo(0.48, 0.92);
  pen.lineTo(-0.48, 0.92);
  pen.fill();
}
