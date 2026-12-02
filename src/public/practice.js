/**
 * 개인·단체 미니게임 화면. 종목의 판정 세션과 3D 캐릭터를 초기화한다.
 * pose-test.js의 pose-frame 이벤트를 받아 내 모델의 자세와 종목의 판정을 각각 갱신한다.
 * 단체 모드에서는 부모 화면이 현재 단계를 전달하고, 이 파일은 본게임 성공을 부모에 알린다.
 */
import * as T from 'three';
import { loadChampion, mountPlayerArrow, practiceRig } from './champion3d.js';
import { champions } from './characters.js';
import { mountProps } from './minigames/props.js';
import { mountExpansionStage } from './minigames/expansion-stage.js';
import { games } from './minigames/registry.js';

const select = document.querySelector('#game');
const progress = document.querySelector('#progress');
for (const game of games) select.add(new Option(game.title,game.id));
const fixedGame = new URLSearchParams(location.search).get('game');
let groupPhase, announced = false;
let contestSnapshot;
if (fixedGame && games.some(game => game.id === fixedGame)) {
  select.value = fixedGame;
  select.disabled = true;
  document.body.classList.add('group-camera');
  window.addEventListener('message',event => {
    if (event.origin !== location.origin || event.source !== window.parent) return;
    if(event.data?.type==='contest-state'){
      contestSnapshot=event.data.contest;
      session?.receive?.(contestSnapshot);
      if(groupPhase==='minigame' && session?.complete && !announced){
        announced=true;
        window.parent.postMessage('group-success',location.origin);
      }
      showChallenge();
      renderStage?.();
      return;
    }
    if(event.data?.type==='contest-retry'){session?.retry?.();return;}
    if(event.data?.type!=='group-phase')return;
    const phase = event.data.phase;
    if (!['practice','minigame'].includes(phase) || groupPhase === phase) return;
    groupPhase = phase;
    document.querySelector('#again').hidden = phase === 'minigame';
    restart();
  });
  window.parent.postMessage('group-loaded',location.origin);
}
let session, track, renderStage;
const challenge = document.querySelector('#challenge');
const cue = challenge.querySelector('#challenge-cue');
const symbol = challenge.querySelector('#challenge-symbol');
const score = challenge.querySelector('#challenge-score');
const lane = challenge.querySelector('.putting-lane');
const meter = challenge.querySelector('.challenge-meter i');
const gameStage=mountExpansionStage(document.querySelector('#practice-model'));

/** 필드 값이 달라질 때만 텍스트를 바꾼다. @param {Element} node 대상 @param {string} value 표시값 */
function write(node,value) {
  if (node.textContent !== value) node.textContent=value;
}
/** 현재 세션의 목표·점수·타이밍과 골프공 좌표(0~1)를 화면에 반영한다. */
function showChallenge() {
  const state=session.state;
  gameStage.update(select.value,state);
  challenge.hidden=!state;
  if (!state) return;
  if (challenge.dataset.signal !== state.signal) challenge.dataset.signal=state.signal;
  write(cue,state.cue);
  write(symbol,state.symbol);
  write(score,state.players?.length?state.players.map(p=>p.name+' '+p.score+'점').join(' · '):state.score+' / '+state.goal);
  meter.style.transform='scaleX('+state.meter+')';
  if (!lane.hidden) {
    lane.style.setProperty('--ball',state.ball*100+'%');
    lane.style.setProperty('--hole',state.hole*100+'%');
  }
}
/**
 * 현재 종목으로 새 판정 세션을 만들고 안내를 초기화한다. 연습 재시작과 단체 단계 전환에서 사용한다.
 */
function restart() {
  announced = false;
  session?.dispose?.();
  const game = games.find(item => item.id === select.value);
  session = game.create();
  session.configure?.({live:groupPhase==='minigame',send:input=>window.parent.postMessage({type:'contest-action',input},location.origin)});
  if(groupPhase==='minigame')session.receive?.(contestSnapshot);
  challenge.dataset.game=game.id;
  lane.hidden=game.id !== 'tilt-putt';
  document.body.classList.toggle('party-challenge', Boolean(session.state));
  showChallenge();
  renderStage?.();
  document.querySelector('#instruction').textContent = game.instruction;
  progress.textContent = '동작을 기다리는 중…';
}
select.onchange = restart;
document.querySelector('#again').onclick = restart;
restart();
// 같은 프레임을 모델에 전달하고 종목 판정에도 사용한다. 성공 신호는 본게임에서 세션당 한 번만 보낸다.
document.addEventListener('pose-frame',event => {
  const frame = event.detail ?? {now:performance.now()};
  let message = session.update(frame);
  track?.(frame.points,frame.world,frame.now);
  showChallenge();
  if (groupPhase === 'minigame' && session.complete) {
    message = '도전 성공! 결과를 기록해 주세요.';
    if (!announced) window.parent.postMessage('group-success',location.origin);
    announced = true;
  }
  if (progress.textContent !== message) progress.textContent = message;
});
const id = new URLSearchParams(location.search).get('id');
const avatar = Object.hasOwn(champions,id) ? id : 'lime';
/**
 * 대표 GLB를 불러와 카메라 입력을 리그에 연결한다. 단체 모드에서는 동료 모델도 뒤편에 배치한다.
 * @returns {Promise<void>} 내 모델과 렌더러 연결을 마치면 완료된다. 초기화 실패 시 호출부가 안내를 표시한다.
 */
async function showModel() {
  const panel = document.querySelector('#practice-model');
  const subject = await loadChampion(avatar);
  const renderer = new T.WebGLRenderer({antialias:true});
  panel.append(renderer.domElement);
  const scene = new T.Scene();
  scene.background = new T.Color(0xe5e0f1);
  scene.add(subject.model,new T.HemisphereLight(0xfff6e9,0x9b93ab,2.4));
  const sun = new T.DirectionalLight(0xffefda,2);
  sun.position.set(2,4,3);
  scene.add(sun);
  const camera = new T.PerspectiveCamera(36,1,.1,30);
  const h = champions[avatar].height;
  const apply = practiceRig(subject);
  const props = mountProps(scene,h);
  const arrow = mountPlayerArrow(panel,champions[avatar].name);
  /** 현재 판정 상태로 소품을 갱신한 뒤 내 캐릭터와 함께 그린다. */
  const render = () => {
    camera.updateMatrixWorld();
    arrow.update(camera,subject);
    props.update(select.value,session.state,camera.aspect);
    renderer.render(scene,camera);
  };
  renderStage = render;
  track = (points,world,now) => {apply(points,world,now ?? performance.now());render();};
  const peerIds = fixedGame ? (new URLSearchParams(location.search).get('peers') || '').split(',')
    .filter(peer => peer !== avatar && Object.hasOwn(champions,peer)).slice(0,7) : [];
  const peers = new Map();
  let closed = false;
  /**
   * 뷰포트 비율과 대표의 키에 맞춰 카메라, 동료의 배치, 캔버스 크기를 갱신하고 다시 그린다.
   */
  function layout() {
    camera.aspect = panel.clientWidth / panel.clientHeight;
    camera.position.set(0,h*.52,Math.max(h*2.5,1.6/camera.aspect));
    camera.lookAt(0,h*.52,0);
    camera.updateProjectionMatrix();
    // 뒤쪽 참가자는 작은 크기로 한 줄에 배치해 내 팔과 카메라 화면을 가리지 않는다.
    const halfHeight = (camera.position.z+2)*Math.tan(T.MathUtils.degToRad(18));
    const width = 2*halfHeight*camera.aspect;
    for (const [index,peer] of peers) {
      const scale = Math.min(.40,width/(peerIds.length+1)*.46);
      peer.model.scale.setScalar(scale);
      const side = index % 2 === 0 ? 1 : -1;
      const column = Math.floor(index/2);
      const count = Math.ceil(peerIds.length/2);
      peer.model.position.set(side*width*(.17+.29*(column+.5)/count),
        h*.52+halfHeight*.80-champions[peerIds[index]].height*scale,-2);
    }
    renderer.setSize(panel.clientWidth,panel.clientHeight,false);
    render();
  }
  const resize = new ResizeObserver(layout);
  resize.observe(panel);
  peerIds.forEach(async (id,index) => {
    try {
      const peer = await loadChampion(id);
      if (closed) return peer.dispose();
      peers.set(index,peer);
      scene.add(peer.model);
      layout();
    } catch { /* 참가자 목록의 초상화는 계속 표시한다. */ }
  });
  document.querySelector('#tracking').textContent = champions[avatar].name + ' · 카메라에서 잡은 위팔과 아래팔 높이를 따라가요.';
  window.addEventListener('pagehide',() => {closed=true; for (const peer of peers.values()) peer.dispose(); resize.disconnect();arrow.dispose();props.dispose();subject.dispose();renderer.dispose();session.dispose?.();},{once:true});
}
showModel().catch(() => {document.querySelector('#tracking').textContent='3D 모델을 열지 못했어요. 카메라로 동작 연습은 계속할 수 있어요.';});

window.addEventListener('keydown',event => {
  if (event.key === 'Escape' && window.parent !== window) window.parent.postMessage('close-practice',location.origin);
});
