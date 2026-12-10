/**
 * 주사위 입력 iframe. 양손 3D 연출과 교체 가능한 인식 세션을 연결한다.
 * 실전에서는 완료를 한 번만 부모에 보내고, practice=1에서는 서버 요청 없이 던지기 연출과 재시작만 처리한다.
 * 부모가 굴리기를 요청하면 서버가 차례와 중복 여부를 검증한다. 미니게임 칸 표시는 방 옵션을 따른다.
 */
import { createDiceRecognizer } from './dice-gesture.js';
import { createDiceInputSession } from './dice-input-session.js';
import { createDiceView } from './dice-view.js';
import { champions } from './characters.js';
import { arenas,courseFor } from './arenas.js';

const query=new URLSearchParams(location.search);
const practicing=query.get('practice')==='1';
if (practicing) {
  document.body.classList.add('dice-practice');
  document.querySelector('h1').textContent='양손으로 던져 보세요';
  document.querySelector('#dice-cancel').hidden=true;
}
const avatar=Object.hasOwn(champions,query.get('avatar'))?query.get('avatar'):'lime';
const map=Object.hasOwn(arenas,query.get('map'))?query.get('map'):'island';
const players=Math.max(2,Math.min(8,Math.trunc(Number(query.get('players'))||4)));
const course=courseFor({players:Array(players)});
const position=Math.max(0,Math.min(course.finish,Math.trunc(Number(query.get('position'))||0)));
const progress=document.querySelector('#dice-progress');
let scene;
try {
  scene=createDiceView(document.querySelector('#dice-view'),{map,avatar,position,course,minigames:query.get('minigames')!=='false'});
} catch {
  progress.textContent='3D 화면을 열지 못했어요. 카메라나 버튼으로 던질 수 있어요.';
}
const session=createDiceInputSession({
  recognizer:createDiceRecognizer(),
  /** 인식 결과의 높이로 손을 움직이고 판정 단계가 바뀌면 읽을 안내를 갱신한다.
   * @param {object} result 손 높이, 추적 여부, 동작 단계를 담은 프레임 판정 결과.
   */
  onResult(result) {
    scene?.setHeight(result.height);
    const instructions={
      waiting:'양손을 아래로 내려 준비해 주세요.',
      ready:'양손을 함께 위로 던져 올려 주세요.',
      rising:'위로 던져 올려 주세요.',
      complete:'주사위를 던지는 중…',
    };
    const hint = result.tracked ? instructions[result.phase] : '양쪽 어깨와 손목이 보이게 앉아 주세요.';
    if (progress.textContent !== hint) progress.textContent = hint;
  },
  /** 완료 시 실전은 부모에 한 번 알리고, 연습은 로컬 던지기·재시작 버튼만 갱신한다. */
  onComplete() {
    document.querySelector('#dice-submit').disabled=true;
    progress.textContent=practicing ? '좋아요! 다시 연습하거나 준비를 눌러 주세요.' : '주사위를 던지는 중…';
    if (practicing) {
      document.querySelector('#dice-submit').hidden=true;
      scene?.throwPreview();
      document.querySelector('#dice-again').hidden=false;
      return;
    }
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
/** 연습만 초기화한다. 서버 요청 없이 손 위치·잠금·완료 안내를 처음으로 돌린다. */
function resetPractice() {
  session.reset();
  scene?.reset();
  document.querySelector('#dice-submit').hidden=false;
  document.querySelector('#dice-submit').disabled=false;
  document.querySelector('#dice-again').hidden=true;
  progress.textContent='양손을 낮게 모은 뒤 위로 던져 올려 주세요.';
}
document.querySelector('#dice-again').addEventListener('click',resetPractice);
// 부모 요청이 잠겨 있었다면 완료 신호를 다시 보낼 수 있게 복구한다.
window.addEventListener('message',event => {
  if (event.origin!==location.origin || event.source!==window.parent || event.data?.type!=='dice-input-retry') return;
  session.reset();
  document.querySelector('#dice-submit').disabled=false;
  progress.textContent='양손을 아래에서 위로 올리거나 버튼으로 던져 주세요.';
});
window.addEventListener('pagehide',() => { session.dispose(); scene?.dispose(); });
