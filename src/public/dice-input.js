/**
 * 주사위 입력 iframe. 양손 3D 연출과 교체 가능한 인식 세션을 연결한다.
 * 완료 신호를 한 번만 부모에게 보내며, 서버의 턴·중복 검증은 부모 앱에서 수행한다.
 */
import { createDiceRecognizer } from './dice-gesture.js';
import { createDiceInputSession } from './dice-input-session.js';
import { createDiceView } from './dice-view.js';
import { champions } from './characters.js';
import { arenas } from './arenas.js';

const query=new URLSearchParams(location.search);
const avatar=Object.hasOwn(champions,query.get('avatar'))?query.get('avatar'):'lime';
const map=Object.hasOwn(arenas,query.get('map'))?query.get('map'):'island';
const position=Math.max(0,Math.min(11,Number(query.get('position'))||0));
const progress=document.querySelector('#dice-progress');
let scene;
try {
  scene=createDiceView(document.querySelector('#dice-view'),{map,avatar,position});
} catch {
  progress.textContent='3D 화면을 열지 못했어요. 카메라나 버튼으로 던질 수 있어요.';
}
const session=createDiceInputSession({
  recognizer:createDiceRecognizer(),
  // 시점 연출은 공통 결과만 사용해 학습 모델의 내부 구조와 독립적으로 동작한다.
  onResult(result) {
    scene?.setHeight(result.height);
    const instructions={
      waiting:'양손을 아래로 내려 준비해 주세요.',
      ready:'양손을 함께 위로 던져 올려 주세요.',
      rising:'위로 던져 올려 주세요.',
      complete:'주사위를 던지는 중…',
    };
    progress.textContent=result.tracked?instructions[result.phase]:'양쪽 어깨와 손목을 카메라에 넣어 주세요.';
  },
  onComplete() {
    document.querySelector('#dice-submit').disabled=true;
    progress.textContent='주사위를 던지는 중…';
    if (window.parent!==window) window.parent.postMessage({type:'dice-input-complete'},location.origin);
  },
});
// 실제 추론과 테스트 프레임이 같은 세션·인식기 경로를 사용한다.
document.addEventListener('pose-frame',event => {
  session.update(event.detail??{now:performance.now()});
});
document.querySelector('#dice-submit').addEventListener('click',session.confirm);
document.querySelector('#dice-cancel').addEventListener('click',() => {
  window.parent.postMessage({type:'dice-input-cancel'},location.origin);
});
// 부모 요청이 잠겨 있었다면 완료 신호를 다시 보낼 수 있게 복구한다.
window.addEventListener('message',event => {
  if (event.origin!==location.origin || event.source!==window.parent || event.data?.type!=='dice-input-retry') return;
  session.reset();
  document.querySelector('#dice-submit').disabled=false;
  progress.textContent='양손을 아래에서 위로 올리거나 버튼으로 던져 주세요.';
});
window.addEventListener('pagehide',() => { session.dispose(); scene?.dispose(); });
