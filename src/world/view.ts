import { type Camera, NeutralToneMapping, RenderPipeline, type Scene, WebGPURenderer } from 'three/webgpu';
import { builtinAOContext, mrt, normalView, pass, screenUV } from 'three/tsl';
import { bilateralBlur } from 'three/addons/tsl/display/BilateralBlurNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import type { Quality } from './quality.ts';

/** How far contact shadows spread, in metres, and how dark they are. Deep shelves need more than corners do. */
const SHADOWS = { reach: 0.55, strength: 1.5 } as const;
/** How many pixels to smooth over, and how different two shadows can be before there is an edge between them. */
const SMOOTHING = { reach: 3, edges: 0.15 } as const;

/** Uses WebGPU where the browser has it, and WebGL 2 everywhere else. */
export async function createRenderer(canvas: HTMLCanvasElement): Promise<WebGPURenderer> {
  const renderer = new WebGPURenderer({ canvas });
  await renderer.init();
  renderer.toneMapping = NeutralToneMapping;
  return renderer;
}

/** The graphics card's name, or nothing when WebGPU is in use, which needs a real one. */
export function graphicsCard(renderer: WebGPURenderer): string {
  // WebGPU only connects to the canvas at the first frame. Asking for WebGL
  // before then would take the canvas away from it, and nothing would be drawn.
  if ('isWebGPUBackend' in renderer.backend) return '';
  const gl = renderer.domElement.getContext('webgl2');
  if (!(gl instanceof WebGL2RenderingContext)) return '';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

/** Returns a function that draws one frame. */
export function createView(renderer: WebGPURenderer, scene: Scene, camera: Camera, quality: Quality): () => void {
  if (!quality.contactShadows) return () => renderer.render(scene, camera);

  // First the shape of what's in view, then the shadows where surfaces meet,
  // then the picture itself with its indirect light dimmed by those shadows.
  const shape = pass(scene, camera, { samples: 0 });
  shape.setMRT(mrt({ output: normalView }));
  // Clear film and nets let light through, so they cast no shadows.
  shape.transparent = false;
  const shadows = ao(shape.getTextureNode('depth'), shape.getTextureNode('output'), camera);
  shadows.resolutionScale = 0.5;
  shadows.radius.value = SHADOWS.reach;
  shadows.scale.value = SHADOWS.strength;
  // The shadows are measured in a few directions only, which leaves grain to smooth out.
  const smooth = bilateralBlur(shadows.getTextureNode(), undefined, SMOOTHING.reach, SMOOTHING.edges);

  const picture = pass(scene, camera, { samples: 4 });
  picture.contextNode = builtinAOContext(smooth.getTextureNode().sample(screenUV).r);
  const pipeline = new RenderPipeline(renderer, picture);
  return () => pipeline.render();
}
