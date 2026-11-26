import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { champions } from './characters.js';

const loader = new GLTFLoader();
const templates = new Map();

export async function loadChampion(id) {
  if (!templates.has(id)) {
    const file = champions[id].model;
    templates.set(id, loader.loadAsync('/champions/' + file + '.glb').catch(error => {
      templates.delete(id);
      throw error;
    }));
  }
  const { scene, animations } = await templates.get(id);
  const model = clone(scene);
  const mixer = new T.AnimationMixer(model);
  const clips = new Map(animations.map(clip => [clip.name, mixer.clipAction(clip)]));
  // The exported rest pose is an A-pose. Freeze a balanced frame for standing.
  const shoulders = [];
  model.traverse(part => {
    if (part.isBone && /^Upper_?Arm[LR]$/i.test(part.name)) shoulders.push(part);
  });
  const neutral = new Map();
  let state, clock = 0;
  function play(next) {
    if (state === next) return;
    state = next;
    clock = 0;
    mixer.stopAllAction();
    const standing = !clips.has(next);
    const action = clips.get(next) ?? clips.get('Walk');
    action.reset().play();
    action.timeScale = standing ? 0 : next === 'Walk' ? 1.55 : 1;
    if (standing) action.time = .10;
    mixer.update(0);
    for (const arm of shoulders) neutral.set(arm, arm.quaternion.clone());
  }
  play('Standing');
  return {
    model, motions:[...clips.keys()], play,
    update(delta) {
      clock += delta;
      mixer.update(delta);
      // Use the actual shoulder rig for a short windup and victory salute.
      if (state === 'Throw' || state === 'Salute') {
        for (const arm of shoulders) {
          const right = arm.name.endsWith('R');
          if (!right && state === 'Throw') continue;
          const angle = state === 'Throw' ? Math.sin(Math.min(1,clock/.55)*Math.PI)*.9 : .82+.12*Math.sin(clock*4);
          arm.quaternion.copy(neutral.get(arm));
          arm.rotateZ((right ? -1 : 1)*angle);
        }
      }
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      model.traverse(part => part.skeleton?.dispose());
      model.removeFromParent();
    },
  };
}
