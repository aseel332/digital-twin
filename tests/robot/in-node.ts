import { readFileSync } from 'node:fs';
import loadMujoco from '@mujoco/mujoco';

// Pulls at one thing in a MuJoCo file and lets everything come to rest, with
// the MuJoCo that loads the trucks. Prints where everything ends up, so that
// Python can compare:
//   node tests/robot/in-node.ts exports/mixed-1.xml '{"body": 3, "force": [90, 0, 60], "pulled": 100, "steps": 1000}'

interface Pull {
  body: number;
  /** In newtons, in MuJoCo's directions. */
  force: number[];
  /** For how many of the steps. */
  pulled: number;
  steps: number;
}

const [file, text] = process.argv.slice(2);
const { body, force, pulled, steps } = JSON.parse(text!) as Pull;
const mujoco = await loadMujoco();
const model = mujoco.MjModel.from_xml_string(readFileSync(file!, 'utf8'))!;
const data = new mujoco.MjData(model);
for (let i = 0; i < steps; i++) {
  data.xfrc_applied.set(i < pulled ? force : [0, 0, 0], body * 6);
  mujoco.mj_step(model, data);
}
console.log(JSON.stringify([...data.qpos]));
