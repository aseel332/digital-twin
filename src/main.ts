import '@fontsource/baloo-2/700.css';
import '@fontsource/baloo-2/800.css';
import '@fontsource/kalam/700.css';
import { PerspectiveCamera, Timer } from 'three/webgpu';
import { viewpoints } from './layout/cameras.ts';
import { stockLocations } from './layout/equipment.ts';
import { emptied, openScene, placeAt, sceneChoices, type OpenScene } from './layout/open-scene.ts';
import { STORE_LAYOUT } from './layout/store-layout.ts';
import type { FixedCamera } from './layout/types.ts';
import { deliveredUnits } from './parcels/loads.ts';
import { LOAD_PATTERNS } from './parcels/parcels.ts';
import { usualLoad, type LoadChoice } from './parcels/truck.ts';
import { obstaclesFrom } from './player/collide.ts';
import { Player } from './player/player.ts';
import { routeFinder } from './player/route.ts';
import { TOUR, Tour } from './player/tour.ts';
import { EYE_HEIGHT } from './player/viewpoint.ts';
import { PRODUCTS } from './products/catalogue.ts';
import { fillCartons, stockShelves } from './products/stock.ts';
import { readAddress, withChoice } from './ui/address.ts';
import { containerAround, detailsOf, showDetails } from './ui/details.ts';
import { FrameRate, SlowWatch } from './ui/frame-rate.ts';
import { connectTour } from './ui/tour-panel.ts';
import { chooseQuality, lowerThan, QUALITY_LEVELS } from './world/quality.ts';
import { createStage } from './world/scene.ts';
import { Selection } from './world/selection.ts';
import { createRenderer, createView, graphicsCard } from './world/view.ts';

const WALKING_ANGLE = 70;
const CAMERA_ANGLE = 60;

async function start(): Promise<void> {
  const address = readAddress(window.location.search);
  const fixed = viewpoints(STORE_LAYOUT).find((camera) => camera.id === address.camera);
  // A task has a load of its own. Unknown ones are ignored.
  const pattern = address.load && address.load in LOAD_PATTERNS ? address.load : undefined;
  const load = { seed: address.seed, ...(pattern && { pattern }) };
  const touring = address.tour && !fixed;
  const open = chooseScene(fixed || touring ? 'store' : address.scene, load);
  fillMenu(open, load, address.quality);

  const canvas = element('view', HTMLCanvasElement);
  const renderer = await createRenderer(canvas);
  const quality = chooseQuality(address.quality, graphicsCard(renderer));
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.pixelRatio));

  const shown = address.empty ? emptied(open) : open;
  const { task } = shown;
  const units = [
    ...stockShelves(PRODUCTS, stockLocations(shown, STORE_LAYOUT), address.seed, task?.stock === undefined ? {} : { [task.target]: task.stock }),
    ...fillCartons(PRODUCTS, shown.equipment),
    ...deliveredUnits(shown, STORE_LAYOUT.types),
  ];
  const stage = await createStage(renderer, STORE_LAYOUT, shown, units, quality);
  const camera = new PerspectiveCamera(fixed ? (fixed.angle ?? CAMERA_ANGLE) : (open.angle ?? WALKING_ANGLE), 1, 0.05, 100);
  const render = createView(renderer, stage.scene, camera, quality);
  const draw = (): void => {
    stage.lookFrom(camera);
    render();
  };
  const selection = new Selection(stage.scene, camera);
  const details = element('details', HTMLElement);
  const select = (x: number, y: number): void => {
    const item = selection.pointAt(x, y);
    const container = item && containerAround(item, shown.equipment);
    const link = container && container !== open.id && !task ? { text: `Open ${container} by itself (O)`, href: `?${withChoice(window.location.search, 'scene', container)}` } : undefined;
    showDetails(details, item && detailsOf(item), link);
  };
  // While walking there is no mouse pointer to click the link with.
  window.addEventListener('keydown', ({ code, repeat, metaKey, ctrlKey, altKey, target }) => {
    // Ctrl+O opens a file, and an O in a menu chooses from it.
    if (code !== 'KeyO' || repeat || metaKey || ctrlKey || altKey || target instanceof HTMLSelectElement) return;
    document.getElementById('open-container')?.click();
  });
  if (task) {
    const goal = element('goal', HTMLElement);
    goal.textContent = task.goal;
    goal.hidden = false;
  }
  const viewer = fixed ? lookThrough(fixed, camera, canvas, select)
    : touring ? showAround(camera, canvas, shown, select)
    : walk(camera, canvas, shown, select);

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
  const slowWatch = new SlowWatch();
  const lower = lowerThan(quality);
  if (lower) element('lower-quality', HTMLAnchorElement).search = withChoice(window.location.search, 'quality', lower.name);

  await renderer.setAnimationLoop((time) => {
    timer.update(time);
    const seconds = timer.getDelta();
    viewer.update(seconds);
    draw();

    const fps = frameRate.tick(seconds);
    if (fps !== null) {
      fpsLabel.textContent = fps.toFixed(0);
      if (lower && slowWatch.add(fps)) element('slow', HTMLElement).hidden = false;
    }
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

/** Selects whatever is at a spot in the picture, with 0, 0 in the middle and 1, 1 at the top right. */
type Select = (x: number, y: number) => void;

function walk(camera: PerspectiveCamera, canvas: HTMLCanvasElement, open: OpenScene, select: Select): Viewer {
  const player = new Player(camera, canvas, open);
  const menu = element('menu', HTMLElement);
  const retryMessage = element('retry', HTMLElement);
  const startButton = element('start', HTMLButtonElement);
  const aim = element('aim', HTMLElement);

  startButton.addEventListener('click', () => player.start());
  player.onStartFailed(() => {
    retryMessage.hidden = false;
  });
  player.onActiveChange((active) => {
    menu.hidden = active;
    aim.hidden = !active;
    retryMessage.hidden = true;
  });
  player.onClick(() => select(0, 0));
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

function lookThrough(
  { name, from, to }: FixedCamera,
  camera: PerspectiveCamera,
  canvas: HTMLCanvasElement,
  select: Select,
): Viewer {
  camera.position.set(from.x, from.up, from.y);
  camera.lookAt(to.x, to.up, to.y);
  useMousePointer(canvas, select);
  return { update: () => {}, position: from, place: `Camera: ${name}` };
}

/** Walks through the store by itself and tells what there is to see. */
function showAround(camera: PerspectiveCamera, canvas: HTMLCanvasElement, open: OpenScene, select: Select): Viewer {
  // People who get sick from moving pictures can go from stop to stop without the walks between them.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tour = new Tour(TOUR, calm ? () => undefined : routeFinder(obstaclesFrom(open.blocks), open.area));
  const showStop = connectTour(element('tour', HTMLElement), tour);
  document.body.classList.add('touring');
  useMousePointer(canvas, select);
  camera.rotation.order = 'YXZ';
  return {
    update: (seconds) => {
      tour.update(seconds);
      camera.position.set(tour.position.x, EYE_HEIGHT, tour.position.y);
      camera.rotation.set(tour.pitch, tour.yaw, 0);
      canvas.style.opacity = String(1 - tour.darkness);
      showStop();
    },
    get position() {
      return tour.position;
    },
    get place() {
      return placeAt(open, tour.position.x, tour.position.y);
    },
  };
}

/** For views that nobody walks around in: hides the menu, and lets the mouse click on anything. */
function useMousePointer(canvas: HTMLCanvasElement, select: Select): void {
  element('menu', HTMLElement).hidden = true;
  element('leave-camera', HTMLElement).hidden = false;
  canvas.addEventListener('click', ({ offsetX, offsetY }) => {
    select((2 * offsetX) / canvas.clientWidth - 1, 1 - (2 * offsetY) / canvas.clientHeight);
  });
}

function chooseScene(id: string, load: LoadChoice): OpenScene {
  const open = openScene(STORE_LAYOUT, id, load) ?? openScene(STORE_LAYOUT, 'store', load);
  if (!open) throw new Error('The layout has no store');
  return open;
}

function fillMenu(open: OpenScene, load: LoadChoice, quality: string | null): void {
  const scenes = sceneChoices(STORE_LAYOUT, load);
  // Any object can be opened from the address, even if the menu doesn't list it.
  if (!scenes.some((choice) => choice.id === open.id)) scenes.push({ id: open.id, name: open.name });
  fillPicker('scene', scenes, open.id);
  fillPicker('camera', [{ id: '', name: 'Choose' }, ...viewpoints(STORE_LAYOUT)], '');
  // The load of a task is part of the job, so it can't be changed.
  const own = open.task?.load?.pattern;
  fillPicker('load', Object.entries(LOAD_PATTERNS).map(([id, { name }]) => ({ id, name })), own ?? load.pattern ?? usualLoad(STORE_LAYOUT));
  element('load-picker', HTMLSelectElement).disabled = own !== undefined;
  fillPicker('quality', [{ id: '', name: 'Automatic' }, ...QUALITY_LEVELS.map((id) => ({ id, name: id[0]!.toUpperCase() + id.slice(1) }))], QUALITY_LEVELS.find((name) => name === quality) ?? '');
  element('take-tour', HTMLAnchorElement).search = withChoice(window.location.search, 'tour', 'on');
  element('leave-camera', HTMLAnchorElement).search = withChoice(window.location.search, 'camera', '');
}

function fillPicker(name: 'scene' | 'camera' | 'load' | 'quality', choices: { id: string; name: string }[], current: string): void {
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
