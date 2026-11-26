import * as T from 'three';
import { loadChampion, practiceRig } from './champion3d.js';
import { champions } from './characters.js';
import { games } from './minigames/registry.js';

const select = document.querySelector('#game');
const progress = document.querySelector('#progress');
for (const game of games) select.add(new Option(game.title,game.id));
const fixedGame = new URLSearchParams(location.search).get('game');
let groupPhase, announced = false;
if (fixedGame && games.some(game => game.id === fixedGame)) {
  select.value = fixedGame;
  select.disabled = true;
  document.body.classList.add('group-camera');
  window.addEventListener('message',event => {
    if (event.origin !== location.origin || event.source !== window.parent || event.data?.type !== 'group-phase') return;
    const phase = event.data.phase;
    if (!['practice','minigame'].includes(phase) || groupPhase === phase) return;
    groupPhase = phase;
    document.querySelector('#again').hidden = phase === 'minigame';
    restart();
  });
  window.parent.postMessage('group-loaded',location.origin);
}
let session, track;
function restart() {
  announced = false;
  session?.dispose?.();
  const game = games.find(item => item.id === select.value);
  session = game.create();
  document.querySelector('#instruction').textContent = game.instruction;
  progress.textContent = '동작을 기다리는 중…';
}
select.onchange = restart;
document.querySelector('#again').onclick = restart;
restart();
document.addEventListener('pose-frame',event => {
  const frame = event.detail ?? {now:performance.now()};
  track?.(frame.points,frame.world);
  let message = session.update(frame);
  if (groupPhase === 'minigame' && session.complete) {
    message = '도전 성공! 결과를 기록해 주세요.';
    if (!announced) window.parent.postMessage('group-success',location.origin);
    announced = true;
  }
  if (progress.textContent !== message) progress.textContent = message;
});
const id = new URLSearchParams(location.search).get('id');
const avatar = Object.hasOwn(champions,id) ? id : 'lime';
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
  const apply = practiceRig(subject.model,avatar === 'octopus');
  const render = () => renderer.render(scene,camera);
  track = (points,world) => {apply(points,world);render();};
  const peerIds = fixedGame ? (new URLSearchParams(location.search).get('peers') || '').split(',')
    .filter(peer => peer !== avatar && Object.hasOwn(champions,peer)).slice(0,7) : [];
  const peers = new Map();
  let closed = false;
  function layout() {
    camera.aspect = panel.clientWidth / panel.clientHeight;
    camera.position.set(0,h*.52,Math.max(h*2,5/camera.aspect));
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
  document.querySelector('#tracking').textContent = champions[avatar].name + (avatar === 'octopus' ? ' · 양팔 높이에 맞춰 날개가 움직여요.' : ' · 어깨와 팔꿈치, 손목 방향을 따라가요.');
  window.addEventListener('pagehide',() => {closed=true; for (const peer of peers.values()) peer.dispose(); resize.disconnect();subject.dispose();renderer.dispose();session.dispose?.();},{once:true});
}
showModel().catch(() => {document.querySelector('#tracking').textContent='3D 모델을 열지 못했어요. 카메라로 동작 연습은 계속할 수 있어요.';});

window.addEventListener('keydown',event => {
  if (event.key === 'Escape' && window.parent !== window) window.parent.postMessage('close-practice',location.origin);
});
