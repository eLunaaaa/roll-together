/**
 * KayKit 리그를 사용한 에린 모션 데모 페이지. 키와 장비를 적용한 시안을 돌려 보고 움직임을 재생한다.
 */
import * as T from 'three';
import { createErin, erinMotions, loadErinAssets } from './erin.js';

const viewport = document.querySelector('#erin-canvas');
const controls = document.querySelector('#erin-motions');
const angle = document.querySelector('#erin-angle');
const status = document.querySelector('#erin-status');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const loopClips = new Set(['Idle_A', 'Walking_A']);

/**
 * 모델과 조명을 불러와 미리보기 장면을 실행한다. 캔버스 크기가 변하면 카메라를 다시 맞추고 페이지를 떠날 때 렌더링 자원을 해제한다.
 * @returns {Promise<void>} 미리보기 초기화가 끝나면 완료된다.
 */
async function preview() {
  const assets = await loadErinAssets();
  const renderer = new T.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  scene.background = new T.Color(0x173f38);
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
  const subject = createErin(assets);
  subject.model.traverse(part => {
    if (part.isMesh) part.castShadow = true;
  });
  scene.add(subject.model);
  viewport.append(renderer.domElement);

  /**
   * 각도 슬라이더의 도 단위 값을 라디안으로 바꾸고, 화면 비율에 맞춰 카메라를 모델 주위로 옮긴다.
   */
  function poseCamera() {
    const radians = T.MathUtils.degToRad(Number(angle.value));
    const distance = Math.max(4.05,2.9/camera.aspect);
    camera.position.set(Math.sin(radians)*distance,1.67,Math.cos(radians)*distance);
    camera.lookAt(0,.84,0);
  }

  const buttons = new Map();
  /**
   * 선택한 모션을 재생하고 활성 버튼과 상태 문구를 갱신한다.
   * @param {string} clip 버튼과 연결된 애니메이션 이름.
   */
  function play(clip) {
    subject.play(clip,{loop:loopClips.has(clip),fade:reduceMotion.matches ? 0 : .1,restart:true});
    for (const [key,button] of buttons) button.setAttribute('aria-pressed',String(key === clip));
    status.textContent = erinMotions[clip];
  }
  for (const [clip,label] of Object.entries(erinMotions)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click',() => play(clip));
    controls.append(button);
    buttons.set(clip,button);
  }
  play('Idle_A');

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
    const idle = buttons.get('Idle_A').getAttribute('aria-pressed') === 'true';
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
