import { PerspectiveCamera, Timer } from 'three/webgpu';
import { openScene, placeAt, sceneChoices, type OpenScene } from './layout/open-scene.ts';
import { STORE_LAYOUT } from './layout/store-layout.ts';
import type { FixedCamera } from './layout/types.ts';
import { Player } from './player/player.ts';
import { readAddress, withChoice } from './ui/address.ts';
import { FrameRate } from './ui/frame-rate.ts';
import { chooseQuality } from './world/quality.ts';
import { createScene } from './world/scene.ts';
import { createRenderer, createView, graphicsCard } from './world/view.ts';

const WALKING_ANGLE = 70;
const CAMERA_ANGLE = 60;

async function start(): Promise<void> {
  const address = readAddress(window.location.search);
  const fixed = STORE_LAYOUT.cameras.find((camera) => camera.id === address.camera);
  const open = chooseScene(fixed ? 'store' : address.scene);
  fillMenu(open);

  const canvas = element('view', HTMLCanvasElement);
  const renderer = await createRenderer(canvas);
  const quality = chooseQuality(address.quality, graphicsCard(renderer));
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.pixelRatio));

  const shown = address.empty ? { ...open, objects: [], racks: [] } : open;
  const scene = await createScene(renderer, STORE_LAYOUT, shown, quality);
  const camera = new PerspectiveCamera(fixed ? CAMERA_ANGLE : WALKING_ANGLE, 1, 0.05, 100);
  const draw = createView(renderer, scene, camera, quality);
  const viewer = fixed ? lookThrough(fixed, camera) : walk(camera, canvas, open);

  const resize = (): void => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  };
  window.addEventListener('resize', resize);
  resize();
  // Drawn here so that a failure shows the error message instead of a blank page.
  viewer.update(0);
  draw();

  const fpsLabel = element('fps', HTMLElement);
  const placeLabel = element('place', HTMLElement);
  const xLabel = element('pos-x', HTMLElement);
  const yLabel = element('pos-y', HTMLElement);
  const timer = new Timer();
  timer.connect(document);
  const frameRate = new FrameRate();

  await renderer.setAnimationLoop((time) => {
    timer.update(time);
    const seconds = timer.getDelta();
    viewer.update(seconds);
    draw();

    const fps = frameRate.tick(seconds);
    if (fps !== null) fpsLabel.textContent = fps.toFixed(0);
    const { x, y } = viewer.position;
    placeLabel.textContent = viewer.place;
    xLabel.textContent = x.toFixed(1);
    yLabel.textContent = y.toFixed(1);
  });
}

/** Whatever is moving the camera. */
interface Viewer {
  update(seconds: number): void;
  readonly position: { x: number; y: number };
  readonly place: string;
}

function walk(camera: PerspectiveCamera, canvas: HTMLCanvasElement, open: OpenScene): Viewer {
  const player = new Player(camera, canvas, open);
  const menu = element('menu', HTMLElement);
  const retryMessage = element('retry', HTMLElement);
  const startButton = element('start', HTMLButtonElement);

  startButton.addEventListener('click', () => player.start());
  player.onStartFailed(() => {
    retryMessage.hidden = false;
  });
  player.onActiveChange((active) => {
    menu.hidden = active;
    retryMessage.hidden = true;
  });
  startButton.textContent = 'Click to walk';
  startButton.disabled = false;

  return {
    update: (seconds) => player.update(seconds),
    get position() {
      return player.position;
    },
    get place() {
      return placeAt(open, player.position.x, player.position.y);
    },
  };
}

function lookThrough({ name, from, to }: FixedCamera, camera: PerspectiveCamera): Viewer {
  camera.position.set(from.x, from.up, from.y);
  camera.lookAt(to.x, to.up, to.y);
  element('menu', HTMLElement).hidden = true;
  element('leave-camera', HTMLElement).hidden = false;
  return { update: () => {}, position: from, place: `Camera: ${name}` };
}

function chooseScene(id: string): OpenScene {
  const open = openScene(STORE_LAYOUT, id) ?? openScene(STORE_LAYOUT);
  if (!open) throw new Error('The layout has no store');
  return open;
}

function fillMenu(open: OpenScene): void {
  const scenes = sceneChoices(STORE_LAYOUT);
  // Any object can be opened from the address, even if the menu doesn't list it.
  if (!scenes.some((choice) => choice.id === open.id)) scenes.push({ id: open.id, name: open.name });
  fillPicker('scene', scenes, open.id);
  fillPicker('camera', [{ id: '', name: 'Choose' }, ...STORE_LAYOUT.cameras], '');
  element('leave-camera', HTMLAnchorElement).search = withChoice(window.location.search, 'camera', '');
}

function fillPicker(name: 'scene' | 'camera', choices: { id: string; name: string }[], current: string): void {
  const picker = element(`${name}-picker`, HTMLSelectElement);
  picker.append(...choices.map((choice) => new Option(choice.name, choice.id)));
  // The browser can bring back an old choice after Back or a reload.
  const showCurrent = (): void => {
    picker.value = current;
  };
  showCurrent();
  window.addEventListener('pageshow', showCurrent);
  picker.addEventListener('change', () => {
    window.location.search = withChoice(window.location.search, name, picker.value);
  });
}

function element<T extends HTMLElement>(id: string, type: abstract new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`Missing #${id} in index.html`);
  return found;
}

start().catch((error: unknown) => {
  console.error(error);
  const message = element('error', HTMLElement);
  message.textContent =
    'The 3D view could not start. Check that hardware acceleration is turned on in your browser.';
  message.hidden = false;
});
