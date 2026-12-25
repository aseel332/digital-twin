import { describe, expect, it } from 'vitest';
import { Keyboard } from '../../src/player/keyboard.ts';

function setUp() {
  const target = new EventTarget();
  const keyboard = new Keyboard(target as Window);
  const send = (type: string, code = '', metaKey = false): void => {
    target.dispatchEvent(Object.assign(new Event(type), { code, metaKey }));
  };
  return { keyboard, send };
}

describe('Keyboard', () => {
  it('reads held keys and forgets released ones', () => {
    const { keyboard, send } = setUp();
    send('keydown', 'KeyW');
    send('keydown', 'ArrowRight');
    send('keydown', 'ShiftLeft');
    expect(keyboard.read()).toEqual({ forward: 1, right: 1, fast: true });
    send('keyup', 'KeyW');
    send('keyup', 'ShiftLeft');
    expect(keyboard.read()).toEqual({ forward: 0, right: 1, fast: false });
  });

  it('cancels out opposite keys', () => {
    const { keyboard, send } = setUp();
    send('keydown', 'KeyW');
    send('keydown', 'KeyS');
    expect(keyboard.read().forward).toBe(0);
  });

  it('stops when Cmd is pressed, because the release may never be reported', () => {
    const { keyboard, send } = setUp();
    send('keydown', 'KeyW');
    send('keydown', 'MetaLeft', true);
    send('keydown', 'KeyD', true);
    send('keyup', 'MetaLeft');
    expect(keyboard.read()).toEqual({ forward: 0, right: 0, fast: false });
  });

  it('stops when the window loses focus', () => {
    const { keyboard, send } = setUp();
    send('keydown', 'KeyW');
    send('blur');
    expect(keyboard.read().forward).toBe(0);
  });
});
