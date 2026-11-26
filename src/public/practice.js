import * as T from 'three';
import { loadChampion, practiceRig } from './champion3d.js';
import { champions } from './characters.js';
import { games } from './minigames/registry.js';

const select = document.querySelector('#game');
const progress = document.querySelector('#progress');
for (const game of games) select.add(new Option(game.title,game.id));
let session, track;
function restart() {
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
  const message = session.update(frame);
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
  const resize = new ResizeObserver(() => {
    camera.aspect = panel.clientWidth / panel.clientHeight;
    camera.position.set(0,h*.52,Math.max(h*2,5/camera.aspect));
    camera.lookAt(0,h*.52,0);
    camera.updateProjectionMatrix();
    renderer.setSize(panel.clientWidth,panel.clientHeight,false);
    render();
  });
  resize.observe(panel);
  document.querySelector('#tracking').textContent = champions[avatar].name + (avatar === 'octopus' ? ' · 양팔 높이에 맞춰 날개가 움직여요.' : ' · 어깨와 팔꿈치, 손목 방향을 따라가요.');
  window.addEventListener('pagehide',() => {resize.disconnect();subject.dispose();renderer.dispose();session.dispose?.();},{once:true});
}
showModel().catch(() => {document.querySelector('#tracking').textContent='3D 모델을 열지 못했어요. 카메라로 동작 연습은 계속할 수 있어요.';});

window.addEventListener('keydown',event => {
  if (event.key === 'Escape' && window.parent !== window) window.parent.postMessage('close-practice',location.origin);
});
