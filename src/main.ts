import { PerspectiveCamera, Timer, WebGLRenderer } from 'three';
import { openScene, placeAt, sceneChoices, type OpenScene } from './layout/open-scene.ts';
import { STORE_LAYOUT } from './layout/store-layout.ts';
import { Player } from './player/player.ts';
import { FrameRate } from './ui/frame-rate.ts';
import { createScene } from './world/scene.ts';

function start(): void {
  const open = chooseScene();
  const canvas = element('view', HTMLCanvasElement);
  const menu = element('menu', HTMLElement);
  const fpsLabel = element('fps', HTMLElement);
  const placeLabel = element('place', HTMLElement);
  const xLabel = element('pos-x', HTMLElement);
  const yLabel = element('pos-y', HTMLElement);

  const renderer = new WebGLRenderer({ canvas, antialias: true });
  // Above 2x, extra pixels cost speed without looking sharper.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = createScene(open);
  const camera = new PerspectiveCamera(70, 1, 0.05, 100);
  const player = new Player(camera, canvas, open);

  const retryMessage = element('retry', HTMLElement);
  element('start', HTMLButtonElement).addEventListener('click', () => player.start());
  player.onStartFailed(() => {
    retryMessage.hidden = false;
  });
  player.onActiveChange((active) => {
    menu.hidden = active;
    retryMessage.hidden = true;
  });

  const resize = (): void => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  };
  window.addEventListener('resize', resize);
  resize();

  const timer = new Timer();
  timer.connect(document);
  const frameRate = new FrameRate();

  renderer.setAnimationLoop((time) => {
    timer.update(time);
    const seconds = timer.getDelta();
    player.update(seconds);
    renderer.render(scene, camera);

    const fps = frameRate.tick(seconds);
    if (fps !== null) fpsLabel.textContent = fps.toFixed(0);
    const { x, y } = player.position;
    placeLabel.textContent = placeAt(open, x, y);
    xLabel.textContent = x.toFixed(1);
    yLabel.textContent = y.toFixed(1);
  });
}

/** Opens the part of the store named in the address, such as ?scene=truck. */
function chooseScene(): OpenScene {
  const id = new URLSearchParams(window.location.search).get('scene') ?? 'store';
  const open = openScene(STORE_LAYOUT, id) ?? openScene(STORE_LAYOUT);
  if (!open) throw new Error('The layout has no store');

  const picker = element('scene-picker', HTMLSelectElement);
  const choices = sceneChoices(STORE_LAYOUT);
  // Any object can be opened from the address, even if the menu doesn't list it.
  if (!choices.some((choice) => choice.id === open.id)) choices.push({ id: open.id, name: open.name });
  picker.append(...choices.map((choice) => new Option(choice.name, choice.id)));
  // The browser can bring back an old choice after Back or a reload.
  const showCurrent = (): void => {
    picker.value = open.id;
  };
  showCurrent();
  window.addEventListener('pageshow', showCurrent);
  picker.addEventListener('change', () => {
    window.location.search = new URLSearchParams({ scene: picker.value }).toString();
  });
  return open;
}

function element<T extends HTMLElement>(id: string, type: abstract new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`Missing #${id} in index.html`);
  return found;
}

try {
  start();
} catch (error) {
  console.error(error);
  const message = element('error', HTMLElement);
  message.textContent =
    'The 3D view could not start. Check that hardware acceleration is turned on in your browser.';
  message.hidden = false;
}
