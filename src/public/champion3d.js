/**
 * 대표 GLB의 로딩, 독립 골격 복제와 애니메이션 재생을 관리한다.
 * 보드·시상대·미리보기는 재생 API를 사용하고, 연습 화면은 3D 관절 추정값을 모델 뼈에 적용한다.
 */
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { champions } from './characters.js';

const loader = new GLTFLoader();
const templates = new Map();

/**
 * 대표 GLB의 로딩 결과를 공유하되, 사용하는 장면마다 별도 골격과 애니메이션 믹서를 만든다.
 * @param {string} id characters.js에 등록된 대표 ID.
 * @returns {Promise<{model:import("three").Object3D,motions:string[],play:Function,update:Function,dispose:Function}>} 모델과 재생·갱신·정리 API.
 */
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
  /**
   * 현재 상태에 해당하는 GLB 클립이 없으면 기본 자세에서 팔을 움직여 대기·던지기·승리 동작을 만든다.
   */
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
  /**
   * 재생할 동작을 바꾸고 나머지 클립과 이전 관절 회전을 초기화한다.
   * @param {string} next 재생할 동작 이름.
   * @param {boolean} [restart=false] 같은 동작을 처음부터 다시 재생할지 여부.
   */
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
    /**
     * 시간을 전진시키고 애니메이션이나 계산된 팔 자세를 모델에 반영한다.
     * @param {number} delta 이전 프레임부터 흐른 시간(초).
     */
    update(delta) {
      clock += delta;
      if (clips.has(state)) mixer.update(delta);
      else pose();
    },
    /**
     * 믹서와 복제한 골격을 정리하고 장면에서 모델을 분리한다.
     */
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      model.traverse(part => part.skeleton?.dispose());
      model.removeFromParent();
    },
  };
}

// 카메라의 3D 관절 방향을 모델의 기본 자세 기준으로 변환한다.
/**
 * 카메라 관절 방향을 캐릭터 관절에 적용하는 함수를 만든다.
 * @param {import("three").Object3D} model 복제한 캐릭터 모델.
 * @param {boolean} dragon 루비의 양쪽 날개 관절을 사용할지 여부.
 * @returns {function(object[]?, object[]?):void} 화면 관절의 가시성과 3D 관절 방향을 받아 현재 포즈를 적용하는 함수. 인식이 끊기면 기본 자세로 복원한다.
 */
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
