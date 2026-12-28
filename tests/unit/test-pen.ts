import type { Pen } from '../../src/products/pen.ts';

/** A pen that draws nothing, but remembers what it was asked to do, and refuses numbers and colours that make no sense. */
export function testPen(): { pen: Pen; words: string[]; areas: { x: number; y: number; width: number; height: number }[] } {
  const words: string[] = [];
  const areas: { x: number; y: number; width: number; height: number }[] = [];
  const state: Record<string, unknown> = {};
  const everywhere = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
  let now = { turned: false, clip: everywhere };
  const before: (typeof now)[] = [];
  let path = everywhere;
  const pen = new Proxy(state, {
    get: (_, name: string) => {
      if (name in state) return state[name];
      return (...values: unknown[]) => {
        for (const value of values) if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`${name}(${values.join()})`);
        const [x, y, width, height] = values as [number, number, number, number];
        if (name === 'save') before.push(now);
        if (name === 'restore') now = before.pop()!;
        if (name === 'translate' || name === 'rotate') now = { ...now, turned: true };
        if (name === 'rect') path = { left: x, top: y, right: x + width, bottom: y + height };
        if (name === 'clip') now = { ...now, clip: path };
        if (name === 'measureText') return { width: String(values[0]).length * 50 };
        if (name === 'fillText') words.push(String(values[0]));
        if (name === 'fillRect' && !now.turned) {
          const [left, top] = [Math.max(x, now.clip.left), Math.max(y, now.clip.top)];
          const [right, bottom] = [Math.min(x + width, now.clip.right), Math.min(y + height, now.clip.bottom)];
          areas.push({ x: left, y: top, width: right - left, height: bottom - top });
        }
        return undefined;
      };
    },
    set: (_, name: string, value) => {
      if (/Style$/.test(name) && !/^(#[0-9a-f]{6}|rgb\([\d ]+\/ \d+%\))$/.test(value)) throw new Error(`${name} = ${value}`);
      if (name === 'font' && !/^\d+ [\d.]+px /.test(value)) throw new Error(`font = ${value}`);
      state[name] = value;
      return true;
    },
  });
  return { pen: pen as unknown as Pen, words, areas };
}
