/**
 * 우주복 확인 화면을 연결한다. 다섯 GLB의 관절 클립과 얼굴 셰이프 키를 재생하고,
 * 카메라와 타임라인을 조작해 주사위가 양손에서 출발하는 모습을 확인한다.
 */
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeDie } from './board3d.js';

const motions = {
  'game-idle': { label: '대기', loop: true, mood: 'Neutral' },
  'game-walk': { label: '걷기', loop: true, mood: 'Neutral' },
  'game-run': { label: '달리기', loop: true, mood: 'Happy' },
  'game-jump': { label: '점프', mood: 'Surprised' },
  'game-throw': { label: '양손 던지기', mood: 'Surprised' },
  'game-celebrate': { label: '환호', mood: 'Happy' },
  'game-hands-up': { label: '양손 들기', mood: 'Happy' },
  'game-disappointed': { label: '아쉬움', mood: 'Sad' },
};
const expressions = {
  Auto: '자동', Neutral: '기본', Happy: '기쁨', Sad: '슬픔',
  Angry: '화남', Surprised: '놀람', Blink: '눈 감기', MouthOpen: '입 벌리기',
};
// Blender의 game-throw 키에서 손을 떠나는 16프레임을 초로 맞춘다.
const releaseTime = 16 / 24;
const controls = {
  viewport: document.querySelector('#kenney-canvas'),
  models: document.querySelector('#characters'),
  motions: document.querySelector('#motions'),
  expressions: document.querySelector('#expressions'),
  modelName: document.querySelector('#model-name'),
  motionName: document.querySelector('#motion-name'),
  status: document.querySelector('#status'),
  angle: document.querySelector('#angle'),
  speed: document.querySelector('#speed'),
  camera: document.querySelector('#face-camera'),
  playback: document.querySelector('#playback'),
  replay: document.querySelector('#replay'),
  seek: document.querySelector('#seek'),
  time: document.querySelector('#time'),
};

/**
 * 상태 선택 버튼을 만들고 클릭을 해당 키의 콜백으로 전달한다.
 * @param {HTMLElement} parent 버튼 컨테이너.
 * @param {string} key 재생 상태나 표정 이름.
 * @param {string} label 화면에 표시할 이름.
 * @param {(key:string)=>void} select 클릭을 처리하는 함수.
 */
function addChoice(parent, key, label, select) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.key = key;
  button.textContent = label;
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => select(key));
  parent.append(button);
}

/**
 * 한 그룹의 버튼 중 선택값을 스크린 리더와 CSS에 표시한다.
 * @param {HTMLElement} parent 버튼 컨테이너.
 * @param {string} selected 활성 키.
 */
function markChoice(parent, selected) {
  for (const button of parent.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String((button.dataset.key || button.dataset.model) === selected));
  }
}

/**
 * 캐릭터의 손목과 손뼈 길이를 사용해 양손 사이의 주사위 위치를 계산한다.
 * @param {import("three").Object3D[]} hands GLB에서 찾은 양손 본.
 * @param {import("three").Vector3} output 세계 위치를 기록할 벡터.
 * @param {number} depth 손바닥 중심에서 주사위가 앞쪽으로 나오는 길이(미터).
 */
function gripPoint(hands, output, depth) {
  const left = hands[0].localToWorld(new T.Vector3(0, .042, 0));
  const right = hands[1].localToWorld(new T.Vector3(0, .042, 0));
  output.copy(left).add(right).multiplyScalar(.5);
  output.z += depth;
}

/**
 * 요청한 GLB에 포함된 스킨·얼굴·모션을 찾아 재생 상태를 만든다.
 * @param {import("three").GLTFLoader} loader 3D 파일 로더.
 * @param {string} name 서버에 등록한 캐릭터 이름.
 * @returns {Promise<object>} 재생기, 메시와 손 본을 모은 캐릭터.
 */
async function loadModel(loader, name) {
  const oobi = name === 'Oobi';
  const gripDepth = oobi ? .038 : .051;
  // 새로 연 확인 화면에 이전 Oobi GLB의 던지기 자세가 남지 않게 한다.
  const url = '/kenney/' + name + '.glb' + (oobi ? '?v=throw-2' : '');
  const {scene: model, animations} = await loader.loadAsync(url);
  const mixer = new T.AnimationMixer(model);
  const clips = new Map(animations.map(clip => [clip.name, clip]));
  const faces = [];
  const hands = [];
  model.traverse(part => {
    if (part.isMesh) part.castShadow = true;
    if (part.morphTargetDictionary) faces.push(part);
    if (part.isBone && /^hand\.?[LR]$/.test(part.name)) hands.push(part);
  });
  if (!faces.length || hands.length !== 2 || Object.keys(motions).some(clip => !clips.has(clip))) {
    throw new Error('캐릭터의 모션 또는 표정 데이터가 비어 있습니다.');
  }
  const throwAction = mixer.clipAction(clips.get('game-throw')).play();
  throwAction.time = releaseTime;
  mixer.update(0);
  const releasePoint = new T.Vector3();
  gripPoint(hands, releasePoint, gripDepth);
  mixer.stopAllAction();
  return {model, mixer, clips, faces, hands, gripDepth, releasePoint};
}

/**
 * 캐릭터 스튜디오와 조작부를 준비한다. 모든 재생·표정 계산은 브라우저에서 처리한다.
 * @returns {Promise<void>} 기본 모델을 불러온 뒤 완료.
 */
async function init() {
  const scene = new T.Scene();
  scene.background = new T.Color(0xe2d9f2);
  const renderer = new T.WebGLRenderer({antialias: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .90;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const camera = new T.PerspectiveCamera(33, 1, .04, 20);
  const stage = new T.Mesh(new T.CylinderGeometry(1.15, 1.19, .11, 64),
    new T.MeshStandardMaterial({color: 0xeae1f5, roughness: .8}));
  stage.position.set(0, -.055, .15);
  stage.receiveShadow = true;
  scene.add(stage);
  scene.add(new T.HemisphereLight(0xfff6f1, 0x8b80aa, 2.1));
  const light = new T.DirectionalLight(0xfff3e2, 2.4);
  light.position.set(2, 4, 3);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  Object.assign(light.shadow.camera, {left: -1.65, right: 1.65, top: 1.65, bottom: -1.65});
  light.shadow.normalBias = .013;
  scene.add(light);
  const rim = new T.DirectionalLight(0xe9d5ff, 1.45);
  rim.position.set(-2, 3, -3);
  scene.add(rim);

  const {model: die, orientations} = makeDie(scene);
  die.scale.setScalar(.15);
  die.visible = false;
  const landing = new T.Vector3(.29, .070, .57);
  const spin = new T.Quaternion();
  const tumbling = new T.Euler();
  controls.viewport.append(renderer.domElement);

  const loader = new GLTFLoader();
  const cache = new Map();
  let subject;
  let action;
  let selectedClip = 'game-idle';
  let selectedExpression = 'Auto';
  let paused = false;
  let closeup = false;
  let revision = 0;
  let lastFrame;

  /** 카메라 각도와 확대 상태를 읽어 무대 또는 얼굴에 시점을 맞춘다. */
  function positionCamera() {
    const angle = T.MathUtils.degToRad(Number(controls.angle.value));
    const distance = closeup ? Math.max(1.41, 1.22 / camera.aspect) : Math.max(2.62, 1.9 / camera.aspect);
    camera.position.set(Math.sin(angle) * distance, closeup ? .67 : 1.10, Math.cos(angle) * distance);
    camera.lookAt(0, closeup ? .49 : .46, closeup ? .04 : .16);
  }

  /**
   * 새 동작을 시작하고 이전 몸 동작을 약 0.14초 동안 섞는다.
   * @param {string} clip 새 게임 클립 이름.
   */
  function play(clip) {
    if (!subject) return;
    const previous = action;
    selectedClip = clip;
    action = subject.mixer.clipAction(subject.clips.get(clip));
    for (const motion of Object.keys(motions)) {
      const other = subject.mixer.clipAction(subject.clips.get(motion));
      if (other !== previous && other !== action) other.stop();
    }
    action.reset().setEffectiveWeight(1);
    action.setLoop(motions[clip].loop ? T.LoopRepeat : T.LoopOnce, motions[clip].loop ? Infinity : 1);
    action.clampWhenFinished = true;
    action.play();
    if (previous && previous !== action) previous.crossFadeTo(action, .14, false);
    paused = false;
    controls.playback.textContent = '일시정지';
    controls.seek.max = action.getClip().duration;
    controls.motionName.textContent = motions[clip].label;
    markChoice(controls.motions, clip);
  }

  /**
   * 수동 표정 또는 동작에 맞는 자동 표정을 화면에 반영한다.
   * @param {number} delta 이전 프레임부터 흐른 시간(초). 0은 즉시 반영.
   */
  function updateFace(delta) {
    const elapsed = action.time;
    let mood = selectedExpression === 'Auto' ? motions[selectedClip].mood : selectedExpression;
    if (selectedExpression === 'Auto' && selectedClip === 'game-throw' && elapsed < .38) mood = 'Neutral';
    const blink = selectedExpression === 'Auto' && selectedClip === 'game-idle'
      ? Math.max(0, 1 - Math.abs(elapsed - 2.14) / .09) : 0;
    for (const part of subject.faces) {
      for (const [shape, index] of Object.entries(part.morphTargetDictionary)) {
        const target = shape === mood ? 1 : shape === 'Blink' ? blink : 0;
        part.morphTargetInfluences[index] = delta === 0 ? target
          : T.MathUtils.damp(part.morphTargetInfluences[index], target, 18, delta);
      }
    }
  }

  /** 현재 재생 위치에 맞춰 주사위를 손에 붙이거나 회전시키며 날리고 바닥에 놓는다. */
  function updateDie() {
    // 팔을 교차 페이드하는 동안에는 잡는 위치가 아직 던지기 포즈에 도달하지 않았다.
    die.visible = selectedClip === 'game-throw' && !closeup && action.getEffectiveWeight() >= .999;
    if (!die.visible) return;
    const settled = orientations.get(3);
    const time = action.time;
    if (time < releaseTime) {
      gripPoint(subject.hands, die.position, subject.gripDepth);
      die.quaternion.copy(settled);
      return;
    }
    const flight = T.MathUtils.clamp((time - releaseTime) / .72, 0, 1);
    die.position.copy(subject.releasePoint).lerp(landing, flight);
    // 상체에서 먼저 떨어져 나간 뒤 위로 떠서 회전한다.
    die.position.z = T.MathUtils.lerp(subject.releasePoint.z, landing.z, 1 - (1 - flight) ** 3);
    die.position.y += .25 * Math.sin(flight * Math.PI) ** 2;
    const rotation = T.MathUtils.smoothstep(flight, .16, 1);
    die.quaternion.copy(settled).premultiply(spin.setFromEuler(
      tumbling.set(rotation * Math.PI * 4, rotation * Math.PI * 2, 0),
    ));
  }

  /** 3D 캔버스, 타임라인과 재생 시간을 현재 액션 값으로 그린다. */
  function draw() {
    if (subject && action) {
      updateDie();
      controls.seek.value = action.time;
      controls.time.textContent = action.time.toFixed(2) + ' s';
    }
    renderer.render(scene, camera);
  }

  /**
   * 요청한 캐릭터를 바꾼다. 새 선택이 끼어들면 이전 요청의 완료를 무시한다.
   * @param {string} name 버튼이 지정한 모델 이름.
   */
  async function selectModel(name) {
    const request = ++revision;
    controls.status.textContent = name + ' 불러오는 중…';
    try {
      if (!cache.has(name)) cache.set(name, loadModel(loader, name));
      const next = await cache.get(name);
      if (request !== revision) return;
      if (subject) {
        subject.mixer.stopAllAction();
        subject.model.removeFromParent();
      }
      subject = next;
      action = undefined;
      next.mixer.stopAllAction();
      scene.add(next.model);
      controls.modelName.textContent = name;
      markChoice(controls.models, name);
      controls.status.textContent = '표정과 모션을 선택해 확인할 수 있어요.';
      play(selectedClip);
      updateFace(0);
    } catch (error) {
      cache.delete(name);
      if (request === revision) controls.status.textContent = name + ' 모델을 열지 못했어요. 다시 선택해 주세요.';
      console.error(error);
    }
  }

  for (const [clip, motion] of Object.entries(motions)) addChoice(controls.motions, clip, motion.label, play);
  for (const [key, label] of Object.entries(expressions)) {
    addChoice(controls.expressions, key, label, value => {
      selectedExpression = value;
      markChoice(controls.expressions, value);
      if (subject) updateFace(0);
    });
  }
  markChoice(controls.expressions, selectedExpression);
  controls.models.addEventListener('click', event => {
    const button = event.target.closest('button[data-model]');
    if (button) void selectModel(button.dataset.model);
  });
  controls.angle.addEventListener('input', positionCamera);
  controls.camera.addEventListener('click', () => {
    closeup = !closeup;
    controls.camera.setAttribute('aria-pressed', String(closeup));
    controls.camera.textContent = closeup ? '전신 보기' : '얼굴 확대';
    positionCamera();
  });
  controls.playback.addEventListener('click', () => {
    if (!action) return;
    if (action.paused && action.time >= action.getClip().duration) {
      play(selectedClip);
      return;
    }
    paused = !paused;
    controls.playback.textContent = paused ? '재생' : '일시정지';
  });
  controls.replay.addEventListener('click', () => play(selectedClip));
  controls.seek.addEventListener('input', () => {
    if (!action) return;
    // 재생 위치를 직접 조작할 때는 다른 동작의 페이드가 끼지 않게 한다.
    subject.mixer.stopAllAction();
    action.reset().setEffectiveWeight(1).play();
    action.time = Number(controls.seek.value);
    subject.mixer.update(0);
    paused = true;
    controls.playback.textContent = '재생';
    updateFace(0);
    draw();
  });
  const resize = new ResizeObserver(([entry]) => {
    const {width, height} = entry.contentRect;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    positionCamera();
    renderer.setSize(width, height, false);
  });
  resize.observe(controls.viewport);
  renderer.setAnimationLoop(time => {
    const delta = lastFrame === undefined ? 0 : Math.min((time - lastFrame) / 1000, .08);
    lastFrame = time;
    if (subject && action && !paused) {
      subject.mixer.update(delta * Number(controls.speed.value));
      updateFace(delta);
      if (action.paused) controls.playback.textContent = '다시 재생';
    }
    draw();
  });
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    resize.disconnect();
    renderer.setAnimationLoop(null);
    renderer.dispose();
  });
  await selectModel('Oobi');
}

init().catch(error => {
  controls.status.textContent = '3D 미리보기를 열 수 없어요. WebGL이 켜진 브라우저에서 다시 열어 주세요.';
  console.error(error);
});
