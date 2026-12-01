/**
 * 양손 들기 미니게임 규칙. 개인 연습과 단체 본게임에서 같은 판정을 사용한다.
 * 세션마다 손을 올리기 시작한 시각과 성공 여부를 별도로 보관한다.
 * demo는 판정과 독립된 흰 장갑 시범이며 공용 조작 안내 화면이 재생한다.
 */
import { raiseAndHold } from './control-motions.js';

export const handRaise = {
  id:'hand-raise', title:'양손 들기', demo:raiseAndHold,
  instruction:'두 손목을 어깨보다 높이 올려 1초 유지하세요.',
  /**
   * 양손 들기용 새 판정 세션을 만든다.
   * @returns {{complete:boolean,update:Function}} 성공 여부와 프레임 판정 함수.
   */
  create() {
    let start, complete = false;
    return {
      /**
       * 현재 세션이 성공했는지 반환한다. 성공하면 새 세션을 만들 때까지 true다.
       */
      get complete() { return complete; },
      /**
       * 두 손목이 각 어깨보다 위에 있는 자세가 연속으로 1초 유지되는지 확인한다.
       * @param {object} frame 현재 카메라 추론 프레임.
       * @param {{y:number,visibility:number}[]} [frame.points] MediaPipe 화면 좌표. y는 아래로 증가하고, 관절 미검출이면 생략된다.
       * @param {number} frame.now 추론 시각(ms).
       * @returns {string} 대기·유지·성공 안내 문구.
       */
      update({points, now}) {
        if (complete) return '연습 성공!';
        const visible = [11,12,13,14,15,16].every(i => points?.[i]?.visibility >= .55);
        if (!visible || points[15].y >= points[11].y || points[16].y >= points[12].y) {
          start = undefined;
          return visible ? '양손을 올려 주세요.' : '양쪽 어깨와 팔을 화면에 넣어 주세요.';
        }
        start ??= now;
        complete = now-start >= 1000;
        return complete ? '연습 성공!' : '그대로 유지하세요…';
      },
    };
  },
};
