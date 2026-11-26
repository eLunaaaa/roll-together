/**
 * 대표 3D 미리보기 페이지. URL로 대표를 선택하고 카메라 각도와 모션·표정을 조절한다.
 */
import * as T from 'three';
import { loadChampion } from './champion3d.js';
import { champions } from './characters.js';
const selected = new URLSearchParams(location.search).get('id');
const avatar = Object.hasOwn(champions,selected) ? selected : 'lime';
document.querySelector('#champion-name').textContent = champions[avatar].name;
document.querySelector('#role').textContent = champions[avatar].role;
document.querySelector('#ruby-credit').hidden = avatar !== 'octopus';
document.querySelector('#mira-credit').hidden = avatar !== 'berry';
const selector = document.querySelector('#champion-select');
for (const [id,hero] of Object.entries(champions)) selector.add(new Option(hero.name,id));
selector.value = avatar;
selector.addEventListener('change',() => location.assign('/champion?id=' + selector.value));

const viewport = document.querySelector('#erin-canvas');
const controls = document.querySelector('#erin-motions');
const angle = document.querySelector('#erin-angle');
if (avatar === 'octopus') angle.value = 48;
const status = document.querySelector('#erin-status');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const labels = {Standing:'대기',Walk:'걷기',Run:'달리기',Throw:'주사위 던지기',Salute:'승리 인사',Flutter:'날갯짓'};
const expressions = {Face_Blink:'눈 깜빡임',Face_MouthOpen:'입 벌리기',Face_Smile:'웃음',Face_Surprised:'놀람',Face_Sad:'슬픔',Face_Angry:'화남'};

/**
 * 모델과 조명을 불러와 미리보기 장면을 실행한다. 캔버스 크기가 변하면 카메라를 다시 맞추고 페이지를 떠날 때 렌더링 자원을 해제한다.
 * @returns {Promise<void>} 미리보기 초기화가 끝나면 완료된다.
 */
async function preview() {
  const subject = await loadChampion(avatar);
  const renderer = new T.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  scene.background = new T.Color(0x433f51);
  scene.add(new T.HemisphereLight(0xffedcf,0x8caea6,2.2));
  const key = new T.DirectionalLight(0xffe1ad,2.5);
  key.position.set(3,5,4);
  key.castShadow = true;
  Object.assign(key.shadow.camera,{left:-2,right:2,top:2,bottom:-2});
  key.shadow.mapSize.set(1024,1024);
  key.shadow.normalBias = .025;
  scene.add(key);
  const rim = new T.DirectionalLight(0x8adcc5,2.5);
  rim.position.set(-3,2,-4);
  scene.add(rim);

  const plinth = new T.Mesh(new T.CylinderGeometry(1.05,1.09,.16,48),
    new T.MeshStandardMaterial({color:0x467362,roughness:.88}));
  plinth.position.y = -.08;
  plinth.receiveShadow = true;
  scene.add(plinth);
  const band = new T.Mesh(new T.CylinderGeometry(1.095,1.096,.035,48),
    new T.MeshStandardMaterial({color:0xc8a660,roughness:.55}));
  band.position.y = -.123;
  scene.add(band);

  const camera = new T.PerspectiveCamera(34,1,.1,30);
  const faceControls = document.querySelector('#champion-expressions');
  let faceClose = false;

  subject.model.traverse(part => {
    if (part.isMesh) part.castShadow = true;
  });
  scene.add(subject.model);
  viewport.append(renderer.domElement);

  /**
   * 각도와 화면 비율을 기준으로 카메라를 배치한다. 표정 클립을 고르면 얼굴을 확대한다.
   */
  function poseCamera() {
    const radians = T.MathUtils.degToRad(Number(angle.value));
    const height = champions[avatar].height;
    if (faceClose) {
      const distance = Math.max(.90,.70/camera.aspect);
      const faceHeight = height*.79;
      camera.position.set(Math.sin(radians)*distance,faceHeight+.042,Math.cos(radians)*distance);
      camera.lookAt(0,faceHeight,.04);
      return;
    }
    const halfWidth = avatar === 'octopus' ? 1.95 : 1.25;
    const halfHeight = Math.max(height * .62,1.05);
    const distance = .55 + Math.max(halfHeight,halfWidth/camera.aspect) / Math.tan(T.MathUtils.degToRad(camera.fov/2));
    camera.position.set(Math.sin(radians)*distance,height*.52+distance*.19,Math.cos(radians)*distance);
    camera.lookAt(0,height*.52,0);
  }

  const buttons = new Map();
  /**
   * 선택한 모션을 재생하고 활성 버튼과 상태 문구를 갱신한다.
   * @param {string} clip 버튼과 연결된 애니메이션 이름.
   */
  function play(clip) {
    subject.play(clip,true);
    for (const [key,button] of buttons) button.setAttribute('aria-pressed',String(key === clip));
    status.textContent = buttons.get(clip).textContent;
    faceClose = Object.hasOwn(expressions,clip);
    poseCamera();
  }
  for (const [clip,label] of Object.entries({...labels,...expressions})) {
    const isFace = Object.hasOwn(expressions,clip);
    if ((isFace || clip === 'Flutter') && !subject.motions.includes(clip)) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = avatar === 'berry' && clip === 'Salute' ? '점프 환호' : label;
    button.addEventListener('click',() => play(clip));
    (isFace ? faceControls : controls).append(button);
    buttons.set(clip,button);
  }
  document.querySelector('#champion-face').hidden = !faceControls.childElementCount;
  play('Standing');

  const resize = new ResizeObserver(([entry]) => {
    const {width,height} = entry.contentRect;
    if (!width || !height) return;
    camera.aspect = width/height;
    camera.updateProjectionMatrix();
    poseCamera();
    renderer.setSize(width,height,false);
  });
  resize.observe(viewport);
  angle.addEventListener('input',poseCamera);
  let lastFrame;
  renderer.setAnimationLoop(time => {
    const delta = lastFrame === undefined ? 0 : Math.min((time-lastFrame)/1000,.1);
    lastFrame = time;
    const idle = buttons.get('Standing').getAttribute('aria-pressed') === 'true';
    if (!reduceMotion.matches || !idle) subject.update(delta);
    renderer.render(scene,camera);
  });
  window.addEventListener('pagehide',event => {
    if (event.persisted) return;
    resize.disconnect();
    renderer.setAnimationLoop(null);
    subject.dispose();
    key.shadow.dispose();
    for (const part of [plinth,band]) {
      part.geometry.dispose();
      part.material.dispose();
    }
    renderer.dispose();
  });
}

preview().catch(error => {
  console.error(error);
  status.textContent = '3D 모델을 열지 못했어요. WebGL을 사용할 수 있는 브라우저에서 다시 열어 주세요.';
});
