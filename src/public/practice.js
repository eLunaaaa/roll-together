/**
 * 개인·단체 미니게임 화면. 종목의 판정 세션과 3D 캐릭터를 초기화한다.
 * pose-test.js의 pose-frame 이벤트를 받아 내 모델의 자세와 종목의 판정을 각각 갱신한다.
 * 단체 모드는 서버 시계로 동시 시작하고 종료 기록을 부모에 재전송한다. 제한 시간은 검출 여부와 무관하게 흐른다.
 */
import * as T from 'three';
import { loadChampion, mountPlayerArrow, practiceRig } from './champion3d.js';
import { champions } from './characters.js';
import { mountProps } from './minigames/props.js';
import { mountExpansionStage } from './minigames/expansion-stage.js';
import { mountArenaScene } from './minigames/arena-scene.js';
import { games } from './minigames/registry.js';

const select = document.querySelector('#game');
const progress = document.querySelector('#progress');
for (const game of games) select.add(new Option(game.title,game.id));
const fixedGame = new URLSearchParams(location.search).get('game');
let groupPhase;
let contestSnapshot, groupClock, groupToken, groupPlace, lastReport=0;
if (fixedGame && games.some(game => game.id === fixedGame)) {
  select.value = fixedGame;
  select.disabled = true;
  document.body.classList.add('group-camera');
  window.addEventListener('message',event => {
    if (event.origin !== location.origin || event.source !== window.parent) return;
    if(event.data?.type==='contest-state'){
      contestSnapshot=event.data.contest;
      session?.receive?.(contestSnapshot);

      showChallenge();
      renderStage?.();
      return;
    }
    if(event.data?.type==='contest-retry'){session?.retry?.();return;}
    if(event.data?.type!=='group-phase')return;
    const phase = event.data.phase;
    if (!['practice','minigame','minigame-results'].includes(phase)) return;
    groupPlace=event.data.place;
    groupToken={round:event.data.round,serial:event.data.serial};
    groupClock={...event.data,received:performance.now()};
    if(groupPhase!==phase){
      groupPhase=phase;
      document.querySelector('#again').hidden=phase!=='practice';
      if(phase!=='minigame-results')restart();
    }
    if(phase==='minigame' && event.data.startedAt)session.setClock?.(event.data,performance.now());
  });
  window.parent.postMessage('group-loaded',location.origin);
}
let session, track, renderStage, fallbackStage;
const challenge = document.querySelector('#challenge');
const cue = challenge.querySelector('#challenge-cue');
const symbol = challenge.querySelector('#challenge-symbol');
const score = challenge.querySelector('#challenge-score');
const lane = challenge.querySelector('.putting-lane');
const meter = challenge.querySelector('.challenge-meter i');
const arenaReadout=document.createElement('div');
arenaReadout.className='arena-readout';
document.querySelector('#practice-model').append(arenaReadout);

/** 필드 값이 달라질 때만 텍스트를 바꾼다. @param {Element} node 대상 @param {string} value 표시값 */
function write(node,value) {
  if (node.textContent !== value) node.textContent=value;
}
/** 현재 세션의 목표·점수·타이밍과 골프공 좌표(0~1)를 화면에 반영한다. */
function showChallenge() {
  const state=session.state;
  fallbackStage?.update(select.value,state);
  const lanes=select.value==='hide-seek'?4:select.value==='snow-fight'?3:0;
  arenaReadout.hidden=!lanes;
  if(lanes && state){
    // 선택은 내 화면에만 표시한다. 직전 결과는 서버가 공개한 문구만 사용한다.
    const markup=`<div class="arena-lanes">${Array.from({length:lanes},(_,i)=>`<span class="${i===state.lane?'selected':''}">${i+1}</span>`).join('')}</div><small>${select.value==='snow-fight'?'충전 '+state.power+'/3 · ':''}${state.lastMessage??'장소를 골라 주세요'}</small>`;
    if(arenaReadout.innerHTML!==markup)arenaReadout.innerHTML=markup;
  }
  challenge.hidden=!state;
  if (!state) return;
  if (challenge.dataset.signal !== state.signal) challenge.dataset.signal=state.signal;
  write(cue,state.cue);
  write(symbol,state.symbol);
  write(score,state.players?.length?state.players.map(p=>p.name+' '+p.score+'점').join(' · '):state.score+' / '+state.goal+(state.bestScore>state.score?' · 최고 '+state.bestScore:''));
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
  lastReport=0;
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
  if(groupPhase==='minigame-results')return;
  const waiting=groupPhase==='minigame' && serverTime()<groupClock?.startedAt;
  let message=waiting?'곧 시작해요':session.update(frame);
  track?.(frame.points,frame.world,frame.now);
  showChallenge();
  reportResult();
  if (progress.textContent !== message) progress.textContent = message;
});
/** @returns {number} 최근 서버 시각에 단조 경과 시간을 더한 Unix ms. 시스템 시계 변경에 영향받지 않는다. */
function serverTime(){return groupClock?groupClock.serverNow+performance.now()-groupClock.received:0;}
/** 종료 기록을 부모에게 전달한다. 네트워크 오류나 늦은 부모 초기화에도 1초 간격으로 재시도한다. */
function reportResult(){
  if(groupPhase!=='minigame'||!session.report||performance.now()-lastReport<1000)return;
  lastReport=performance.now();
  window.parent.postMessage({type:'group-result',...groupToken,...session.report},location.origin);
}
// 경기의 실제 시계와 점수 변화만 부모에 전달한다. 매 프레임 중복 재생을 방지한다.
let lastCount, lastScore=0, timedOut=false;
/** @param {string} cue 효과음 이름. 경기 토큰으로 이전 경기의 알림을 구분한다. */
function signalCue(cue){
  window.parent.postMessage({type:'game-cue',cue,...groupToken},location.origin);
}
const clockLabel=document.createElement('strong');
clockLabel.className='minigame-clock';
clockLabel.setAttribute('role','timer');
document.querySelector('#practice-model').append(clockLabel);
// 렌더·검출 프레임이 멈춰도 마감된다. pagehide에서 타이머를 해제한다.
const roundTicker=setInterval(()=>{
  if(groupPhase==='minigame-results'){clockLabel.textContent='경기 종료';return;}
  session.tick?.(performance.now());
  const countdown=groupPhase==='minigame'?Math.max(0,Math.ceil((groupClock.startedAt-serverTime())/1000)):0;
  if(groupPhase==='minigame'){
    if(countdown!==lastCount && countdown<=3)signalCue(countdown?'count':'start');
    const scoreNow=session.state?.score??0;
    if(scoreNow>lastScore)signalCue('point');
    if(!timedOut && session.report?.outcome==='timeout'){signalCue('timeout');timedOut=true;}
    lastCount=countdown;lastScore=scoreNow;
  }else{lastCount=undefined;lastScore=0;timedOut=false;}
  let remaining=session.state?.remainingMs;
  if(contestSnapshot && groupPhase==='minigame')remaining=contestSnapshot.deadline-serverTime();
  else if(session.state?.contestTime!==undefined)remaining=session.state.deadline-session.state.contestTime;
  clockLabel.textContent=countdown?String(countdown):session.complete?'경기 종료':Number.isFinite(remaining)?Math.max(0,Math.ceil(remaining/1000))+'초':'';
  clockLabel.classList.toggle('is-countdown',countdown>0);
  if(session.complete)progress.textContent=session.report?.outcome==='timeout'?'시간 종료 · 최고 기록으로 순위를 정해요.':'도전 완료!';
  reportResult();showChallenge();
},100);
window.addEventListener('pagehide',()=>clearInterval(roundTicker),{once:true});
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
  const arena=mountArenaScene(scene,h);
  const arrow = mountPlayerArrow(panel,champions[avatar].name);
  /** 현재 판정 상태로 소품을 갱신한 뒤 내 캐릭터와 함께 그린다. */
  const render = () => {
    camera.updateMatrixWorld();
    arrow.update(camera,subject);
    props.update(select.value,session.state,camera.aspect);
    arena.update(select.value,session.state,performance.now());
    renderer.render(scene,camera);
  };
  renderStage = render;
  let lastPose,previousFrame=performance.now(),animationFrame;
  track=(points,world,now)=>{lastPose={points,world,now:now??performance.now()};};
  const peerIds = fixedGame ? (new URLSearchParams(location.search).get('peers') || '').split(',')
    .filter(peer => peer !== avatar && Object.hasOwn(champions,peer)).slice(0,7) : [];
  const peers = new Map();
  let closed = false;
  /**
   * 뷰포트 비율과 대표의 키에 맞춰 카메라, 동료의 배치, 캔버스 크기를 갱신하고 다시 그린다.
   */
  function layout() {
    camera.aspect = panel.clientWidth / panel.clientHeight;
    camera.position.set(0,h*1.35,Math.max(h*3.25,h*1.5/(.325*camera.aspect)));
    camera.lookAt(0,h*.43,0);
    camera.updateProjectionMatrix();
    // 동료는 플랫폼 뒤편에 앉은 관중처럼 배치한다. 화면 상단의 카메라 창/타이머를 피한다.
    for (const [index,peer] of peers) {
      const scale=Math.min(.28,1.8/(peerIds.length+1));
      peer.model.scale.setScalar(scale);
      peer.model.position.set((index-(peerIds.length-1)/2)*Math.min(.38,1.8/peerIds.length)*h,0,-h*.65);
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
  /** RAF에서 기존 리그의 대기/달리기/환호와 최신 팔 좌표를 결합한다. 판정·타이머는 별도로 유지한다. */
  function animate(now){
    if(closed)return;
    const delta=Math.min(.05,Math.max(0,(now-previousFrame)/1000));previousFrame=now;
    const state=session.state??{},id=select.value;
    const ended=groupPhase==='minigame-results'||session.complete;
    const success=groupPhase==='minigame-results'?groupPlace===1:session.report?.outcome==='complete'||state.players?.length>0;
    const motion=ended?(success?'Salute':'Standing'):id==='meteor-run'&&lastPose&&now-lastPose.now<500?'Run':'Standing';
    subject.play(motion,false,.16);subject.update(delta);
    if(!ended && motion==='Standing'){
      const pose=lastPose && now-lastPose.now<500 ? lastPose : null;
      apply(pose?.points,pose?.world,now);
    }
    const lanes=id==='hide-seek'?4:id==='snow-fight'?3:0;
    const target=lanes?(state.lane-(lanes-1)/2)*.57*h:id==='meteor-run'?(state.x-.5)*2*h:h*.46;
    subject.model.position.x=T.MathUtils.damp(subject.model.position.x,target,12,delta);
    subject.model.position.z=lanes||id==='meteor-run'?h*.25:0;
    subject.model.scale.setScalar((lanes || id==='meteor-run') ? .68 : .9);
    subject.model.rotation.z=id==='balance-stack'?-state.balance*.09:0;
    for(const peer of peers.values()){peer.play(ended?'Salute':'Standing',false,.16);peer.update(delta);}
    render();animationFrame=requestAnimationFrame(animate);
  }
  animationFrame=requestAnimationFrame(animate);
  document.querySelector('#tracking').textContent = champions[avatar].name + ' · 카메라에서 잡은 위팔과 아래팔 높이를 따라가요.';
  window.addEventListener('pagehide',() => {closed=true;cancelAnimationFrame(animationFrame);arena.dispose(); for (const peer of peers.values()) peer.dispose(); resize.disconnect();arrow.dispose();props.dispose();subject.dispose();renderer.dispose();session.dispose?.();},{once:true});
}
// WebGL이나 모델 로드에 실패하면 기존 2D 필드에서 운석과 타이밍을 계속 볼 수 있다.
showModel().catch(() => {
  fallbackStage=mountExpansionStage(document.querySelector('#practice-model'));
  document.querySelector('#tracking').textContent='3D 모델을 열지 못했어요. 카메라로 동작 연습은 계속할 수 있어요.';
  showChallenge();
});

window.addEventListener('keydown',event => {
  if (event.key === 'Escape' && window.parent !== window) window.parent.postMessage('close-practice',location.origin);
});
