import type { Tour } from '../player/tour.ts';

/** Shows what the tour tells, with buttons and keys to control it. Returns what to call after every frame. */
export function connectTour(panel: HTMLElement, tour: Tour): () => void {
  const find = <T extends HTMLElement>(name: string): T => panel.querySelector<T>(`#tour-${name}`)!;
  const [step, title, text] = [find('step'), find('title'), find('text')];
  const [back, pause, next] = [find<HTMLButtonElement>('back'), find<HTMLButtonElement>('pause'), find<HTMLButtonElement>('next')];

  const act = {
    back: () => tour.jumpTo(tour.number - 1),
    pause: () => {
      tour.paused = !tour.paused;
    },
    // After the last stop it starts again.
    next: () => tour.jumpTo(tour.number === tour.count ? 1 : tour.number + 1),
  };
  back.addEventListener('click', act.back);
  pause.addEventListener('click', act.pause);
  next.addEventListener('click', act.next);
  panel.ownerDocument.addEventListener('keydown', (event) => {
    const { code, repeat, metaKey, ctrlKey, altKey, target } = event;
    if (repeat || metaKey || ctrlKey || altKey) return;
    if (code === 'ArrowLeft' && tour.number > 1) act.back();
    else if (code === 'ArrowRight') act.next();
    // On a button, the space bar already does something.
    else if (code === 'Space' && !(target instanceof HTMLButtonElement)) act.pause();
    else return;
    event.preventDefault();
  });

  let shown = '';
  panel.hidden = false;
  return () => {
    const { number, count, paused, stop } = tour;
    const now = `${number} ${paused}`;
    if (now === shown) return;
    shown = now;
    step.textContent = `Stop ${number} of ${count}`;
    title.textContent = stop.title;
    text.textContent = stop.text;
    back.disabled = number === 1;
    pause.textContent = paused ? 'Go on' : 'Pause';
    next.textContent = number === count ? 'Start again' : 'Next';
  };
}
