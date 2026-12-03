/**
 * 보드·시상대·연습 화면에 Kenney 모델의 독립 스킨과 애니메이션 믹서를 제공한다.
 * 내 캐릭터의 머리 위 표식을 카메라 화면에 투영하고, 연습 화면은 MediaPipe 관절 좌표에서 팔 올림 정도를 구해 실제 모델에 적용한다.
 */
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { champions } from './characters.js';
import { throwGrip, throwGripDepth, throwRelease } from './kenney-throw.js';

const loader = new GLTFLoader();
const templates = new Map();
const motions = {
  Standing:'game-idle', Walk:'game-walk', Run:'game-run', Jump:'game-jump',
  Throw:'game-throw', Salute:'game-celebrate', HandsUp:'game-hands-up', Disappointed:'game-disappointed',
};
const oneShots = new Set(['Throw','Jump','HandsUp','Disappointed']);

/**
 * 각 장면에서 독립적으로 재생할 수 있는 선택 캐릭터를 불러온다.
 * @param {string} id 방에서 사용하는 캐릭터 ID.
 * @returns {Promise<object>} 모델, 모션·표정 재생과 정리 API.
 */
export async function loadChampion(id) {
  const {model:name} = champions[id];
  if (!templates.has(name)) {
    templates.set(name, loader.loadAsync('/kenney/' + name + '.glb').catch(error => {
      templates.delete(name);
      throw error;
    }));
  }
  const {scene, animations} = await templates.get(name);
  const model = clone(scene);
  const mixer = new T.AnimationMixer(model);
  const clips = new Map(animations.map(clip => [clip.name,mixer.clipAction(clip)]));
  const bones = new Map();
  const faces = [];
  model.traverse(part => {
    if (part.isBone) bones.set(part.name,part);
    if (part.morphTargetDictionary) faces.push(part);
  });
  const hands = ['handL','handR'].map(name => bones.get(name));
  const gripDepth = throwGripDepth(name);
  let action, state;

  /**
   * 현재 상태에 해당하는 표정과 대기 중 눈 깜빡임을 얼굴에 반영한다.
   */
  function updateFace() {
    const time = action?.time ?? 0;
    const mood = state==='Salute' ? 'Happy' : state==='Disappointed' ? 'Sad'
      : state==='Throw' && time>=throwRelease-.12 ? 'Surprised' : '';
    const blink = state==='Standing' ? Math.max(0,1-Math.abs(time-2.14)/.09) : 0;
    for (const face of faces) {
      for (const [name,morph] of Object.entries(face.morphTargetDictionary)) {
        face.morphTargetInfluences[morph] = name==='Blink' ? blink : Number(name===mood);
      }
    }
  }

  /**
   * 지정한 게임 상태의 동작을 재생한다.
   * @param {string} next motions에 등록한 게임 상태.
   * @param {boolean} [restart=false] 같은 모션의 재생 위치를 초기화할지 여부.
   * @param {number} [blend=0] 이전 동작과 섞는 초. 보드의 정확한 주사위 시각은 기본 0을 유지한다.
   */
  function play(next,restart=false,blend=0) {
    if (state===next && !restart) return;
    const selected = clips.get(motions[next]);
    if (!selected) return;
    const previous=action;
    const fade=blend>0 && previous && previous!==selected;
    if(!fade)mixer.stopAllAction();
    state = next;
    action = selected.reset().setEffectiveWeight(1).setEffectiveTimeScale(1);
    action.setLoop(oneShots.has(next)?T.LoopOnce:T.LoopRepeat,oneShots.has(next)?1:Infinity);
    action.clampWhenFinished = true;
    action.play();
    if(fade)previous.crossFadeTo(action,Math.min(.3,blend),false);
    mixer.update(0);
    updateFace();
  }

  /**
   * 현재 모션에서 지정한 시각을 즉시 적용한다.
   * @param {number} time 애니메이션 시작부터 경과한 초.
   */
  function seek(time) {
    action.time = T.MathUtils.clamp(time,0,action.getClip().duration);
    mixer.update(0);
    updateFace();
  }

  // 헬멧까지 몸통 뼈에 묶인 모델이다. 기본 자세의 머리 위 점을 뼈 좌표로 한 번만 변환한다.
  const anchor = bones.get('torso') ?? model;
  const crown = new T.Vector3(0,champions[id].height + .06,0);
  anchor.worldToLocal(model.localToWorld(crown));

  const release = new T.Vector3();
  play('Throw');
  seek(throwRelease);
  throwGrip(model,hands,gripDepth,release);
  play('Standing');

  return {
    model,bones,release,play,seek,
    /** @param {T.Vector3} out 재사용 벡터. @returns {T.Vector3} 이동·점프·부모 배율까지 적용한 머리 위 월드 위치. */
    headPosition(out) { return anchor.localToWorld(out.copy(crown)); },
    /**
     * 현재 손 자세에서 모델 기준 주사위 위치를 구한다.
     * @param {T.Vector3} out 결과를 담을 벡터.
     * @returns {T.Vector3} out에 저장한 위치.
     */
    grip(out) {
      return throwGrip(model,hands,gripDepth,out);
    },
    /**
     * 현재 클립을 지정한 시간만큼 전진시킨다.
     * @param {number} delta 마지막 렌더 이후 경과한 초.
     */
    update(delta) {
      mixer.update(delta);
      updateFace();
    },
    /** 이 사용처의 믹서와 골격을 해제한다. 템플릿의 메시, 재질은 공유한다. */
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      model.traverse(part => part.skeleton?.dispose());
      model.removeFromParent();
    },
  };
}

/**
 * 꾸밈옷과 헬멧을 고려해 안전한 기본·양손 올림 포즈 사이에서 실제 팔의 높이를 따라간다.
 * @param {object} subject loadChampion으로 생성한 연습용 캐릭터.
 * @returns {(points:object[]|undefined,world:object[]|undefined,now:number)=>void} 카메라 프레임을 적용하는 함수.
 */
export function practiceRig(subject) {
  const parts = [['L',11,13,15],['R',12,14,16]].map(([side,shoulder,elbow,wrist]) => {
    const upper = subject.bones.get('upper-arm'+side);
    const lower = subject.bones.get('forearm'+side);
    const hand = subject.bones.get('hand'+side);
    return {bones:[upper,lower,hand],joints:[shoulder,elbow,wrist],weights:[0,0]};
  });
  subject.play('HandsUp',true);
  subject.seek(.70);
  for (const arm of parts) arm.raised = arm.bones.map(bone=>bone.quaternion.clone());
  subject.play('Standing',true);
  for (const arm of parts) arm.down = arm.bones.map(bone=>bone.quaternion.clone());
  let last;

  return (points,world,now) => {
    const delta = last == null ? 1/30 : T.MathUtils.clamp((now-last)/1000,1/120,.1);
    last = now;
    for (const {bones,joints,weights,raised,down} of parts) {
      const tracked = joints.every(index => points?.[index]?.visibility>=.55 && world?.[index]);
      const target = [0,0];
      if (tracked) {
        const [shoulder,elbow,wrist] = joints.map(index => world[index]);
        target[0] = T.MathUtils.smoothstep(lift(shoulder,elbow),-.80,.65);
        target[1] = T.MathUtils.smoothstep(lift(elbow,wrist),-.80,.77);
      }
      weights[0] = T.MathUtils.damp(weights[0],target[0],15,delta);
      weights[1] = T.MathUtils.damp(weights[1],target[1],15,delta);
      bones[0].quaternion.copy(down[0]).slerp(raised[0],weights[0]);
      bones[1].quaternion.copy(down[1]).slerp(raised[1],weights[1]);
      bones[2].quaternion.copy(down[2]).slerp(raised[2],weights[1]);
    }
  };
}

/**
 * 카메라에서 잡은 두 관절의 3D 방향을 위쪽 성분으로 표현한다.
 * @param {{x:number,y:number,z:number}} from 가까운 쪽 관절.
 * @param {{x:number,y:number,z:number}} to 끝 쪽 관절.
 * @returns {number} 길이 대비 높이 차이(-1~1).
 */
function lift(from,to) {
  const dx = to.x-from.x;
  const up = from.y-to.y;
  const dz = to.z-from.z;
  return up / (Math.hypot(dx,up,dz)||1);
}

/**
 * 현재 사용자의 3D 대표 위에 카메라를 향하는 일정 픽셀 크기의 화살표 하나를 붙인다.
 * @param {HTMLElement} container 캔버스와 크기가 같은 오버레이 또는 캔버스를 감싼 요소.
 * @param {string} owner 현재 사용자를 식별할 이름 또는 대표 ID. 접근성 이름에도 사용한다.
 * @returns {object} update로 월드 좌표를 화면에 투영하고 dispose로 표식을 제거한다.
 */
export function mountPlayerArrow(container,owner) {
  const arrow = document.createElement('span');
  arrow.className = 'player-arrow';
  arrow.setAttribute('role','img');
  arrow.setAttribute('aria-label','내 캐릭터 · '+owner);
  arrow.hidden = true;
  container.append(arrow);
  const point = new T.Vector3();
  return {
    /**
     * @param {T.Camera} camera 현재 카메라. @param {object|undefined} subject 로드된 대표.
     * @param {T.Object3D} fallback GLB 로딩 중 표시하는 말. @param {number} height 초상화 기준 머리 높이.
     */
    update(camera,subject,fallback,height) {
      if (subject) subject.headPosition(point);
      else fallback.localToWorld(point.set(0,height,0));
      point.project(camera);
      arrow.hidden = Math.abs(point.x) >= 1 || Math.abs(point.y) >= 1 || Math.abs(point.z) >= 1;
      if (arrow.hidden) return;
      arrow.style.left = (50 + point.x * 50) + '%';
      arrow.style.top = (50 - point.y * 50) + '%';
    },
    /** 화면 종료 시 DOM 표식을 해제한다. */
    dispose() { arrow.remove(); },
  };
}
