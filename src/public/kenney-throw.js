/**
 * Kenney의 양손 주사위 모션에서 손에 붙는 위치와 비행을 계산한다.
 * 보드와 캐릭터 확인 화면이 같은 길이와 손을 놓는 시각을 사용한다.
 */
import * as T from 'three';

export const throwRelease = 16 / 24;
export const heldDieScale = .15;
const left = new T.Vector3();
const right = new T.Vector3();
const spin = new T.Quaternion();
const angles = new T.Euler();

/**
 * 모델에 맞는 손바닥 앞쪽 간격을 반환한다.
 * @param {string} name Kenney GLB의 캐릭터 파일명.
 * @returns {number} 모델 좌표의 앞쪽 거리.
 */
export const throwGripDepth = name => name === 'Oobi' ? .038 : .051;

/**
 * 양손의 손바닥 위치에서 모델 기준 주사위 중심을 계산한다.
 * @param {T.Object3D} model 캐릭터 루트.
 * @param {T.Object3D[]} hands 양손 본 두 개.
 * @param {number} depth 손바닥 앞으로 나오는 거리.
 * @param {T.Vector3} out 결과를 담을 모델 좌표 벡터.
 * @returns {T.Vector3} out에 저장한 주사위 중심.
 */
export function throwGrip(model, hands, depth, out) {
  hands[0].localToWorld(left.set(0,.042,0));
  hands[1].localToWorld(right.set(0,.042,0));
  model.worldToLocal(out.copy(left).lerp(right,.5));
  out.z += depth;
  return out;
}

/**
 * 손을 떠난 6면체가 상체에서 먼저 멀어지도록 비행 위치와 회전을 설정한다.
 * @param {T.Object3D} die 주사위 그룹.
 * @param {T.Vector3} start 손을 놓는 순간의 위치.
 * @param {T.Vector3} end 착지할 위치.
 * @param {T.Quaternion} settled 서버 결과면의 회전.
 * @param {number} progress 비행 진행량(0~1).
 */
export function poseDieFlight(die, start, end, settled, progress) {
  die.position.copy(start).lerp(end,progress);
  die.position.z = T.MathUtils.lerp(start.z,end.z,1-(1-progress)**3);
  die.position.y += .25*Math.sin(progress*Math.PI)**2;
  const turns = T.MathUtils.smoothstep(progress,.16,1);
  die.quaternion.copy(settled).premultiply(spin.setFromEuler(
    angles.set(turns*Math.PI*4,turns*Math.PI*2,0),
  ));
}
