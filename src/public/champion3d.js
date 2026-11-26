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

// 카메라의 3D 관절 방향을 모델의 기본 자세 기준으로 변환한다.
export function practiceRig(model, dragon) {
  const bones = new Map();
  model.traverse(b => { if (b.isBone) bones.set(b.name,b); });
  const links = [];
  for (const [side,offset] of [['L',0],['R',1]]) {
    const joints = dragon ? [[offset ? 'Bone085' : 'Bone042',11,15]]
      : [['Upper_Arm'+side,11,13],['Lower_Arm'+side,13,15]];
    for (const [name,a,b] of joints) {
      const bone = bones.get(name);
      const child = bone?.children.find(o => o.isBone);
      if (child) links.push({bone,rest:bone.quaternion.clone(),axis:child.position.clone().normalize(),a:a+offset,b:b+offset,offset});
    }
  }
  return (points,world) => {
    for (const {bone,rest,axis,a,b,offset} of links) {
      bone.quaternion.copy(rest);
      if (!(points?.[a]?.visibility >= .55 && points?.[b]?.visibility >= .55 && world?.[a] && world?.[b])) continue;
      const from=world[a], to=world[b];
      if (dragon) {
        const lift = Math.atan2(from.y-to.y,Math.abs(to.x-from.x)+.02);
        bone.rotateZ((offset ? -1 : 1)*lift*.45);
      } else {
        const direction = new T.Vector3(to.x-from.x,from.y-to.y,from.z-to.z);
        if (direction.lengthSq()<.00001) continue;
        direction.normalize().applyQuaternion(bone.parent.getWorldQuaternion(new T.Quaternion()).invert());
        bone.quaternion.premultiply(new T.Quaternion().setFromUnitVectors(axis.clone().applyQuaternion(rest),direction));
      }
    }
  };
}
