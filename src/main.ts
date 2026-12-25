import { PerspectiveCamera, Timer, WebGLRenderer } from 'three';
import { Player } from './player/player';
import { FrameRate } from './ui/frame-rate';
import { createScene, STORE } from './world/scene';

/** Closest the walker can get to the edge of the floor, in metres. */
const EDGE_MARGIN = 0.3;
/** Just inside the truck door, facing into the store. */
const SPAWN = { x: 1, z: 7.25, yaw: -Math.PI / 2 };

function start(): void {
  const canvas = element('view', HTMLCanvasElement);
  const startButton = element('start', HTMLButtonElement);
  const fpsLabel = element('fps', HTMLElement);
  const xLabel = element('pos-x', HTMLElement);
  const yLabel = element('pos-y', HTMLElement);

  const renderer = new WebGLRenderer({ canvas, antialias: true });
  // Above 2x, extra pixels cost speed without looking sharper.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = createScene();
  const camera = new PerspectiveCamera(70, 1, 0.05, 100);
  const player = new Player(
    camera,
    canvas,
    {
      minX: EDGE_MARGIN,
      maxX: STORE.width - EDGE_MARGIN,
      minZ: EDGE_MARGIN,
      maxZ: STORE.depth - EDGE_MARGIN,
    },
    SPAWN,
  );

  startButton.addEventListener('click', () => player.start());
  player.onActiveChange((active) => {
    startButton.hidden = active;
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
    xLabel.textContent = player.position.x.toFixed(1);
    // The floor plan calls this axis y.
    yLabel.textContent = player.position.z.toFixed(1);
  });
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
