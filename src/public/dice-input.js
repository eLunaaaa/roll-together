/**
 * 주사위 입력 iframe. 양손 3D 연출과 pose-frame의 기본 규칙 판정을 연결한다.
 * 완료 신호를 한 번만 부모에게 보내며, 서버의 턴·중복 검증은 부모 앱에서 수행한다.
 */
import { DiceGesture } from './dice-gesture.js';
import { createDiceView } from './dice-view.js';
import { champions } from './characters.js';
import { arenas } from './arenas.js';

const query=new URLSearchParams(location.search);
const avatar=Object.hasOwn(champions,query.get('avatar'))?query.get('avatar'):'lime';
const map=Object.hasOwn(arenas,query.get('map'))?query.get('map'):'island';
const position=Math.max(0,Math.min(11,Number(query.get('position'))||0));
const progress=document.querySelector('#dice-progress');
const gesture=new DiceGesture();
let scene,submitted=false;
try {
  scene=createDiceView(document.querySelector('#dice-view'),{map,avatar,position});
} catch {
  progress.textContent='3D 화면을 열지 못했어요. 카메라나 버튼으로 던질 수 있어요.';
}
/** 완료 신호를 한 번만 보낸다. 카메라 인식과 대체 버튼은 같은 서버 요청으로 이어진다. */
function submit() {
  if (submitted || window.parent===window) return;
  submitted=true;
  document.querySelector('#dice-submit').disabled=true;
  progress.textContent='주사위를 던지는 중…';
  window.parent.postMessage({type:'dice-input-complete'},location.origin);
}
// 실제 카메라 추론과 테스트 좌표가 같은 판정 경로를 사용한다.
document.addEventListener('pose-frame',event => {
  if (submitted) return;
  const {points,now}=event.detail??{};
  const result=gesture.update(points,now);
  scene?.setHeight(result.height);
  progress.textContent=result.tracked? `위아래로 ${result.count}/2회`:'양쪽 어깨와 손목을 카메라에 넣어 주세요.';
  if (result.complete) submit();
});
document.querySelector('#dice-submit').addEventListener('click',submit);
document.querySelector('#dice-cancel').addEventListener('click',() => {
  window.parent.postMessage({type:'dice-input-cancel'},location.origin);
});
// 부모 요청이 잠겨 있었다면 완료 신호를 다시 보낼 수 있게 복구한다.
window.addEventListener('message',event => {
  if (event.origin!==location.origin || event.source!==window.parent || event.data?.type!=='dice-input-retry') return;
  submitted=false;
  gesture.reset();
  document.querySelector('#dice-submit').disabled=false;
  progress.textContent='다시 흔들거나 버튼으로 던져 주세요.';
});
window.addEventListener('pagehide',() => scene?.dispose());
