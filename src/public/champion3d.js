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
  // Keep both soles on the tile when standing. Pose each arm around the
  // character's horizontal axes, accounting for the original bone roll.
  const arms = [];
  const rotation = new T.Quaternion();
  model.traverse(bone => {
    if (!bone.isBone || !/^(Upper|Lower)_Arm[LR]$/.test(bone.name)) return;
    const inverse = bone.parent.getWorldQuaternion(new T.Quaternion()).invert();
    arms.push({
      bone, rest:bone.quaternion.clone(), side:bone.name.endsWith('R') ? 1 : -1,
      upper:bone.name.startsWith('Upper'),
      forward:new T.Vector3(1,0,0).applyQuaternion(inverse),
      lateral:new T.Vector3(0,0,1).applyQuaternion(inverse),
    });
  });
  let state, clock = 0;
  function pose() {
    if (clips.has(state)) return;
    for (const {bone,rest,side,upper,forward,lateral} of arms) {
      const breath = .012 * Math.sin(clock * 2.2);
      const salute = state === 'Salute' && side === 1 ? 2.19 + .08*Math.sin(clock*3.5) : 0;
      const toss = state === 'Throw' && side === 1 ? Math.sin(Math.min(1,clock/1.25)*Math.PI) : 0;
      bone.quaternion.copy(rest);
      if (upper) {
        bone.quaternion.premultiply(rotation.setFromAxisAngle(lateral,side*(.30+breath-salute)));
        bone.quaternion.premultiply(rotation.setFromAxisAngle(forward,-.09-.95*toss));
      } else {
        bone.quaternion.premultiply(rotation.setFromAxisAngle(forward,-.16-.52*toss-.41*salute));
      }
    }
  }
  function play(next, restart = false) {
    if (state === next && !restart) return;
    mixer.stopAllAction();
    for (const {bone,rest} of arms) bone.quaternion.copy(rest);
    state = next;
    clock = 0;
    const action = clips.get(next);
    if (action) {
      action.reset().play();
      action.timeScale = next === 'Walk' ? 1.15 : 1;
      mixer.update(0);
    } else pose();
  }
  play('Standing');
  return {
    model, motions:[...clips.keys()], play,
    update(delta) {
      clock += delta;
      if (clips.has(state)) mixer.update(delta);
      else pose();
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      model.traverse(part => part.skeleton?.dispose());
      model.removeFromParent();
    },
  };
}
