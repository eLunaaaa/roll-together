/**
 * 주사위 입력의 공통 진행 모듈. 인식기와 화면을 연결하고 완료 요청을 한 번으로 제한한다.
 * 규칙·학습 인식기는 update(frame) 결과만 전달하며 서버 요청과 시점 전환은 부모 앱이 맡는다.
 */

/**
 * 교체 가능한 인식기를 받는 한 턴의 입력 세션을 만든다.
 * @param {object} options 세션 의존성과 콜백.
 * @param {{update:Function,reset:Function,dispose:Function}} options.recognizer 관절 프레임 인식기.
 * @param {Function} options.onResult 손 위치·단계·진행률을 화면에 반영하는 콜백.
 * @param {Function} options.onComplete 인식 또는 대체 버튼으로 완료됐을 때 호출한다.
 * @returns {{update:Function,confirm:Function,reset:Function,dispose:Function}} 입력·재시도·해제 API.
 */
export function createDiceInputSession({recognizer,onResult,onComplete}) {
  let submitted=false,disposed=false;
  /** 인식기 종류와 관계없이 이 턴의 완료를 한 번만 전달한다. */
  function confirm() {
    if (submitted || disposed) return;
    submitted=true;
    onComplete();
  }
  return {
    /** 좌표·시각을 인식기에 전달하고 결과를 화면과 완료 콜백에 반영한다. */
    update(frame) {
      if (submitted || disposed) return;
      const result=recognizer.update(frame);
      onResult(result);
      if (result.complete) confirm();
    },
    confirm,
    /** 요청 재시도 시 완료 잠금과 인식기의 준비 상태를 초기화한다. */
    reset() {
      if (disposed) return;
      submitted=false;
      recognizer.reset();
    },
    /** 닫힌 화면에서 늦은 입력을 받지 않고 인식기 자원을 해제한다. */
    dispose() {
      if (disposed) return;
      disposed=true;
      recognizer.dispose();
    },
  };
}
