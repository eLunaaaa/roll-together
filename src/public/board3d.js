/**
 * 서버 방 상태를 받아 3D 보드와 시상대를 그린다.
 * 보드에서는 주사위 회전, 말의 경로 이동, 내 시점, 상점 방문자 관전과 상점 이후의 연속 이동을 처리한다. 화면이 바뀌면 렌더러를 정리한다.
 */
import * as T from 'three';
import { champions, portraitUrl } from './characters.js';
import { loadChampion, mountPlayerArrow } from './champion3d.js';
import { rollTiming, movementStart } from './series.js';
import { buildArena, addLabels } from './court3d.js';
import { heldDieScale, poseDieFlight, throwRelease } from './kenney-throw.js';

const halfTurn = Math.PI / 2;
const faces = [
  [3, 0, -halfTurn, 0], [4, 0, halfTurn, 0],
  [1, -halfTurn, 0, 0], [6, halfTurn, 0, 0],
  [2, 0, 0, 0], [5, 0, Math.PI, 0],
];
const pips = {
  1:[[0,0]], 2:[[-1,-1],[1,1]], 3:[[-1,-1],[0,0],[1,1]],
  4:[[-1,-1],[1,-1],[-1,1],[1,1]],
  5:[[-1,-1],[1,-1],[0,0],[-1,1],[1,1]],
  6:[[-1,-1],[1,-1],[-1,0],[1,0],[-1,1],[1,1]],
};

/**
 * 도형과 단색 재질로 메시를 만들어 부모에 추가한다.
 * @param {import("three").Object3D} parent 메시를 붙일 객체.
 * @param {import("three").BufferGeometry} geometry 메시 도형.
 * @param {number} color RGB 색상값.
 * @param {number} x 부모 기준 X 좌표.
 * @param {number} y 부모 기준 높이.
 * @param {number} z 부모 기준 Z 좌표.
 * @returns {import("three").Mesh} 장면에 추가한 메시.
 */
function mesh(parent, geometry, color, x, y, z) {
  const model = new T.Mesh(geometry, new T.MeshStandardMaterial({color, roughness:.8}));
  model.position.set(x,y,z);
  parent.add(model);
  return model;
}
/**
 * 지정한 위치에 구를 추가한다. parent는 부모, color는 RGB 색상값, x/y/z는 부모 좌표, sx/sy/sz는 각 축의 크기다.
 * @returns {import("three").Mesh} 크기를 조정한 구 메시.
 */
function ball(parent,color,x,y,z,sx,sy,sz) {
  const model = mesh(parent,new T.SphereGeometry(1,16,12),color,x,y,z);
  model.scale.set(sx,sy,sz);
  return model;
}
/**
 * 지정한 위치에 원기둥을 추가한다. parent는 부모, color는 색상, x/y/z는 부모 좌표다. top과 bottom은 반지름, height는 높이, sides는 둘레 분할 수다.
 * @returns {import("three").Mesh} 원기둥 메시.
 */
function cylinder(parent,color,x,y,z,top,bottom,height,sides=24) {
  return mesh(parent,new T.CylinderGeometry(top,bottom,height,sides),color,x,y,z);
}
/**
 * 초상화로 말의 자리를 표시하고 모델이 준비되면 GLB로 교체한다.
 * @param {import("three").Scene} scene 말을 추가할 장면.
 * @param {string} avatar 대표 ID.
 * @param {number} scale 말에 적용할 월드 크기 배율.
 * @returns {{model:import("three").Group, ready:Promise, dispose:Function}} 말 그룹, 로딩 완료 신호와 정리 함수.
 */
function token(scene,avatar,scale) {
  const model = new T.Group();
  scene.add(model);
  const contact = new T.Mesh(new T.CircleGeometry(.27,32),
    new T.MeshBasicMaterial({color:0x352f4c,transparent:true,opacity:.17,depthWrite:false}));
  contact.rotation.x=-Math.PI/2;
  contact.scale.set(scale,scale*.75,1);
  contact.position.y=.008;
  model.add(contact);
  const pawn = {model,scale};
  let disposed = false;
  // A portrait stays visible during loading and on a failed model request.
  const card = new T.Sprite(new T.SpriteMaterial({color:0xe9cc96}));
  card.position.y=.43*scale;
  card.scale.set(.60*scale,.60*scale,1);
  model.add(card);
  const portrait = new T.TextureLoader().load(portraitUrl(avatar), texture => {
    if (disposed) return;
    texture.colorSpace=T.SRGBColorSpace;
    card.material.map=texture;
    card.material.color.set(0xffffff);
    card.material.needsUpdate=true;
  });
  pawn.ready = loadChampion(avatar).then(champion => {
    if (disposed) return champion.dispose();
    pawn.animation = champion;
    champion.model.scale.setScalar(scale);
    model.add(champion.model);
    card.visible=false;
  }).catch(error => console.warn('대표 모델을 불러오지 못했어요.',error));
  pawn.dispose = () => {
    disposed=true;
    pawn.animation?.dispose();
    card.removeFromParent();
    card.material.dispose();
    portrait.dispose();
    contact.geometry.dispose();
    contact.material.dispose();
    model.removeFromParent();
  };
  return pawn;
}
/**
 * 6면 주사위와 각 눈금을 위로 올리는 회전을 만든다.
 * @param {import("three").Scene} scene 주사위를 넣을 장면.
 * @returns {{model:import("three").Group,orientations:Map<number,import("three").Quaternion>}} 모델과 눈금별 목표 회전.
 */
export function makeDie(scene) {
  const model = new T.Group();
  scene.add(model);
  mesh(model,new T.BoxGeometry(.88,.88,.88),0xfff5d6,0,0,0);
  const orientations = new Map();
  for (const [value,x,y,z] of faces) {
    const side = new T.Group();
    side.rotation.set(x,y,z);
    model.add(side);
    for (const [px,py] of pips[value]) ball(side,0x365345,px*.23,py*.23,.44,.058,.058,.015);
    const normal = new T.Vector3(0,0,1).applyQuaternion(side.quaternion);
    orientations.set(value,new T.Quaternion().setFromUnitVectors(normal,new T.Vector3(0,1,0)));
  }
  return {model,orientations};
}

/**
 * 경기장, 카메라, 말 렌더 루프를 만든다. 클라이언트에서는 서버가 정한 눈금과 위치를 받아 연출한다.
 * @param {string} map 경기장 ID.
 * @param {boolean} [minigames=true] 미니게임 칸 표시 여부.
 * @param {string} viewer 이 화면을 보는 플레이어 이름.
 * @param {object} course 참가 인원별 경로·상점 배치.
 * @returns {{attach:Function,update:Function,dispose:Function}} 캔버스 연결, 상태 반영, 자원 해제 API.
 */
export function createBoardScene(map, viewer, minigames=true, course) {
  const meadow = map === 'meadow';
  const renderer = new T.WebGLRenderer({antialias:true,alpha:false});
  const canvas = renderer.domElement;
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    canvas.parentElement?.classList.remove('has-3d');
  });
  canvas.addEventListener('webglcontextrestored', () => canvas.parentElement?.classList.add('has-3d'));
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.07;
  const scene = new T.Scene();
  scene.background = new T.Color(meadow ? 0xcde4f8 : 0xc9eee8);
  const camera = new T.OrthographicCamera(-7,7,4,-4,.1,60);
  const cameraOffset = new T.Vector3(3.9,7.4,9);
  const cameraTarget = new T.Vector3();
  const orbitOffset=new T.Vector3(), orbitAxis=new T.Vector3(0,1,0);
  let shopAngle=0;
  const projected = new T.Vector3();
  const overlay = document.createElement('div');
  overlay.className = 'board-overlay';
  const indicator = document.createElement('span');
  indicator.className = 'board-focus';
  overlay.append(indicator);
  const arrow = mountPlayerArrow(overlay,viewer);
  scene.add(new T.HemisphereLight(0xfff7de,0x86a993,2.1));
  const sun = new T.DirectionalLight(0xfff3d5,2);
  sun.position.set(-4,8,5);
  scene.add(sun);
  const arena = buildArena(scene,map,minigames,course);
  const {points} = arena;
  const die = makeDie(scene);
  die.model.visible = false;
  die.model.quaternion.copy(die.orientations.get(1));
  const pawns = new Map();
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const stepDuration = rollTiming.step;
  const grip = new T.Vector3();
  const flightEnd = new T.Vector3(.29,.88*heldDieScale/2,.57);
  const landingPoint = new T.Vector3();
  const landing = new T.Vector3();
  const faceRotation = new T.Quaternion();
  const focusHold = 850;
  let pending, state, started = 0, lastFrame, focusName;
  const resize = new ResizeObserver(([entry]) => {
    const {width,height} = entry.contentRect;
    if (!width || !height) return;
    const aspect = width/height;
    const vertical = Math.max(2.02, 2.38/aspect);
    Object.assign(camera,{left:-vertical*aspect,right:vertical*aspect,top:vertical,bottom:-vertical});
    camera.updateProjectionMatrix();
    renderer.setSize(width,height,false);
  });
  // 프레임마다 눈금 공개와 말 이동을 같은 경과 시간에서 계산한다. 완주한 사용자는 현재 차례를 관전한다.
  renderer.setAnimationLoop(time => {
    if (!state || !canvas.isConnected || renderer.getContext().isContextLost()) return;
    arena.update(reduceMotion.matches?0:time);
    const delta = lastFrame == null ? 0 : Math.min((time-lastFrame)/1000, .1);
    const elapsed = Math.max(0,time-started);
    const walkStart = pending?.continuation ? 0 : movementStart;
    const walkingEnd = pending ? walkStart+(pending.to-pending.from)*stepDuration : 0;
    const following = pending && elapsed < (reduceMotion.matches ? rollTiming.reveal : walkingEnd+focusHold);
    const viewerFinished = state.players.find(player => player.name === viewer)?.position === points.length-1;
    const actor = following ? pending.name : state.phase==='shop' ? state.shop.name : state.phase==='gamble'?state.gamble.name: viewerFinished ? state.players[state.turn].name : viewer;
    const landed = die.orientations.get(state.roll?.value ?? 1);
    for (const [index,player] of state.players.entries()) {
      const pawn = pawns.get(player.name);
      const travelling = !reduceMotion.matches && pending?.name === player.name && elapsed < walkingEnd;
      const step = travelling ? Math.max(0,elapsed-walkStart)/stepDuration + pending.from : player.position;
      const current = Math.floor(step);
      const fraction = step-current;
      const destination = points[Math.min(current+1, points.length-1)];
      pawn.model.position.copy(points[current]).lerp(destination,fraction);
      const crowd = state.players.length > 4;
      pawn.model.position.x += crowd ? (index % 4 - 1.5) * .36 : (index % 2 ? .36 : -.36);
      pawn.model.position.z += (index < (crowd ? 4 : 2) ? -1 : 1) * (crowd ? .28 : .33);
      if (pawn.animation) {
        // 같은 서버 연출 시각에서 팔 자세와 주사위 이탈 위치를 계산한다.
        if (travelling && elapsed < walkStart) {
          pawn.animation.play('Throw',pawn.throwSerial !== pending.serial);
          pawn.throwSerial = pending.serial;
          pawn.animation.seek(elapsed/1000);
        } else {
          const moving = travelling && elapsed >= walkStart;
          pawn.animation.play(moving ? (pending.to-pending.from>=4?'Run':'Walk') : 'Standing');
          pawn.animation.update(reduceMotion.matches ? 0 : delta*(moving ? 1.8 : 1));
        }
      }
      if (travelling && fraction > 0) {
        const direction = destination.clone().sub(points[current]);
        pawn.model.rotation.y = Math.atan2(direction.x,direction.z);
      } else pawn.model.rotation.y = .27;
    }
    const actorPawn = pawns.get(actor);
    const focus = actorPawn?.model;
    if (focus) {
      const target = projected.copy(focus.position);
      target.y = .5;
      if(state.phase==='shop'&&(!following||elapsed>=walkingEnd)){
        const angle=arena.shopAngles.get(state.shop.position)??0;
        target.x-=Math.sin(angle)*.8;target.z-=Math.cos(angle)*.8;target.y=.8;
      }
      // 시점은 높이를 고정해 캐릭터의 걸음에 맞춰 흔들리지 않게 한다.
      const blend = lastFrame == null || reduceMotion.matches ? 1 : 1-Math.exp(-Math.min(time-lastFrame,100)/165);
      cameraTarget.lerp(target,blend);
      // 현재 상점의 실제 방향으로 돌아 NPC 얼굴과 선택 장면을 보여준다.
      const desiredAngle=state.phase==='shop' && (!following || elapsed>=walkingEnd)?arena.shopAngles.get(state.shop.position)??0:0;
      shopAngle+=(desiredAngle-shopAngle)*blend;
      orbitOffset.copy(cameraOffset).applyAxisAngle(orbitAxis,shopAngle);
      camera.position.copy(cameraTarget).add(orbitOffset);
      camera.lookAt(cameraTarget);
      camera.updateMatrixWorld();
      if (focusName !== actor) {
        focusName = actor;
        indicator.textContent = actor === viewer ? '내 시점' : actor + '님 따라가는 중';
      }
    }
    lastFrame = time;

    die.model.visible = Boolean(following && focus && elapsed < walkStart);
    if (die.model.visible) {
      const avatar = actorPawn.animation;
      const model = avatar?.model || actorPawn.model;
      die.model.scale.setScalar(actorPawn.scale*heldDieScale);
      const seconds = elapsed/1000;
      const released = seconds >= throwRelease;
      if (avatar && !reduceMotion.matches && !released) {
        die.model.position.copy(avatar.grip(grip));
        die.model.quaternion.copy(landed);
      } else {
        const progress = avatar && !reduceMotion.matches
          ? T.MathUtils.clamp((seconds-throwRelease)/(rollTiming.toss/1000-throwRelease),0,1) : 1;
        // 발판 바깥에 떨어지는 경우 주사위의 밑면을 낮은 지형 표면에 맞춘다.
        model.localToWorld(landingPoint.copy(flightEnd));
        const onPlatform = points.some(point => Math.abs(point.x-landingPoint.x)<.71
          && Math.abs(point.z-landingPoint.z)<.71);
        landingPoint.y = (onPlatform ? .30 : .06) + .88*heldDieScale*actorPawn.scale/2;
        model.worldToLocal(landing.copy(landingPoint));
        poseDieFlight(die.model,avatar?.release || landing,landing,landed,progress);
      }
      model.localToWorld(die.model.position);
      die.model.quaternion.premultiply(model.getWorldQuaternion(faceRotation));
    }
    // 관전 대상(actor)이 바뀌어도 로컬 계정(viewer)의 말에만 표식을 붙인다.
    const mine = pawns.get(viewer);
    if (mine) arrow.update(camera,mine.animation,mine.model,.85*mine.scale);
    for (const [index,player] of state.players.entries()) {
      const {model,label} = pawns.get(player.name);
      projected.copy(model.position);
      projected.y += champions[player.avatar].height * pawns.get(player.name).scale + .09;
      projected.project(camera);
      const visible = Math.abs(projected.x)<.96 && Math.abs(projected.y)<.91;
      label.hidden = !visible;
      if (visible) {
        const stacked = state.players.slice(0,index).filter(other => pawns.get(other.name).model.position.distanceTo(model.position)<.92).length;
        label.style.left = (projected.x*.5+.5)*100 + '%';
        label.style.top = (projected.y*-.5+.5)*100 + '%';
        const nearMine = mine && mine.model.position.distanceTo(model.position) < .92;
        label.style.marginTop = -(stacked*16 + (nearMine ? 22 : 0)) + 'px';
        label.classList.toggle('in-focus', player.name === actor);
      }
    }
    renderer.render(scene,camera);
  });
  return {
    /**
     * 보드 화면을 다시 그렸을 때 기존 캔버스와 이름표를 새 DOM에 연결한다.
     * @param {HTMLElement} container 보드 영역.
     */
    attach(container) {
      resize.disconnect();
      container.append(canvas,overlay);
      if (!renderer.getContext().isContextLost()) container.classList.add('has-3d');
      resize.observe(container);
    },
    /**
     * 서버 스냅샷을 반영하고 새 주사위 기록이 있으면 연출 시작 시각을 기록한다.
     * @param {object} next 참가자와 위치를 포함한 방 상태.
     * @param {object
     * null} roll 새 주사위 기록 또는 null.
     */
    update(next, roll) {
      for (const player of next.players) {
        if (pawns.has(player.name)) continue;
        const label = document.createElement('span');
        label.className = 'board-name';
        label.textContent = player.name === viewer ? player.name + ' (나)' : player.name;
        overlay.append(label);
        pawns.set(player.name,Object.assign(token(scene,player.avatar,next.players.length>4?.56:.84),{label}));
      }
      state = next;
      if (roll) {
        pending = roll;
        started = performance.now();
      }
    },
    /**
     * 렌더 루프와 크기 감시를 종료하고 말과 장면의 GPU 자원을 해제한다.
     */
    dispose() {
      resize.disconnect();
      renderer.setAnimationLoop(null);
      arrow.dispose();
      for (const pawn of pawns.values()) pawn.dispose?.();
      arena.dispose();
      scene.traverse(model => {
        model.material?.map?.dispose();
        model.geometry?.dispose();
        model.material?.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

/**
 * 색상에 맞춘 손잡이 컵 트로피를 추가한다.
 * @param {import("three").Scene} scene 트로피를 넣을 장면.
 * @param {number} x 좌우 위치.
 * @param {number} y 높이.
 * @param {number} z 앞뒤 위치.
 * @param {number} color 금속 RGB 색상값.
 * @returns {import("three").Group} 트로피 전체를 담은 그룹.
 */
function trophy(scene,x,y,z,color) {
  const cup = new T.Group();
  cup.position.set(x,y,z);
  scene.add(cup);
  cylinder(cup,0x334655,0,.05,0,.17,.19,.10,12);
  cylinder(cup,color,0,.17,0,.048,.067,.20,12);
  const bowl = mesh(cup,new T.LatheGeometry([
    new T.Vector2(.03,.22),new T.Vector2(.12,.27),new T.Vector2(.178,.37),
    new T.Vector2(.181,.48),new T.Vector2(.155,.48),new T.Vector2(.15,.38),
    new T.Vector2(.10,.30),new T.Vector2(0,.27),
  ],32),color,0,0,0);
  bowl.material.metalness = .40;
  bowl.material.roughness = .35;
  for (const side of [-1,1]) {
    const handle = mesh(cup,new T.TorusGeometry(.105,.026,10,24),color,side*.18,.375,0);
    handle.scale.set(.77,1,1);
  }
  return cup;
}

/**
 * 순위대로 대표, 단상과 트로피를 배치하고 승리 애니메이션을 재생한다.
 * @param {HTMLElement} container 시상대 캔버스를 넣을 영역.
 * @param {{avatar:string,name:string}[]} winners 순위 순서로 정렬한 최대 세 명.
 * @param {string} viewer 시상대에서 표식을 붙일 로컬 계정 이름.
 * @returns {{dispose:Function}} 시상대 렌더러와 자원을 정리하는 API.
 */
export function createPodiumScene(container,winners,viewer) {
  const renderer = new T.WebGLRenderer({antialias:true});
  const canvas = renderer.domElement;
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene();
  scene.background = new T.Color(0xe2dcf0);
  const camera = new T.OrthographicCamera(-4,4,2.6,-2.6,.1,50);
  camera.position.set(.35,3.45,10);
  camera.lookAt(0,1.08,0);
  scene.add(new T.HemisphereLight(0xffecb2,0x738ac3,2.5));
  const key = new T.DirectionalLight(0xfff0c0,2.5);
  key.position.set(-3,5,4);
  scene.add(key);
  cylinder(scene,0x615676,0,-.17,0,3.46,3.56,.33,64).scale.z=.7;
  cylinder(scene,0xaba0c1,0,-.015,0,3.26,3.28,.12,64).scale.z=.68;

  const metals = [0xf9be4f,0xc9dce6,0xd38e58];
  const heights = [1.22,.77,.49];
  const awards = [];
  const podiumPawns = [];
  const plaques = [];
  for (const [index,player] of winners.entries()) {
    const x = winners.length === 2 ? [1.04,-1.04][index] : [0,-2.03,2.03][index];
    const height = heights[index];
    mesh(scene,new T.BoxGeometry(1.74,height,1.55),metals[index],x,height/2,0);
    mesh(scene,new T.BoxGeometry(1.78,.08,1.58),0xfff1d1,x,height+.035,0);
    plaques.push({text:String(index+1),x,y:height*.51,z:.781,width:.51,height:Math.min(.66,height*.88)});
    const pawn = token(scene,player.avatar,1.12);
    podiumPawns.push(pawn);
    const character = pawn.model;
    character.position.set(x-.24,height+.075,.08);
    character.rotation.y = .13;
    const cup = trophy(scene,x+.40,height+.075,.50,metals[index]);
    if (index === 0) cup.scale.setScalar(1.24);
    awards.push(cup);
  }
  const mine = podiumPawns[winners.findIndex(player => player.name === viewer)];
  const arrow = mine ? mountPlayerArrow(container,viewer) : null;
  addLabels(scene,plaques,false);
  for (let index=0; index<25; index++) {
    const x = Math.sin(index*2.4)*(1.8+(index%4)*.48);
    const y = 1.13+(index%8)*.28;
    const bit = mesh(scene,new T.BoxGeometry(.075,.17,.04),[0xf8c758,0xff8a89,0x83d2bd][index%3],x,y,-1.22-(index%3)*.45);
    bit.rotation.z = index*.83;
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastFrame;
  const renderFrame = time => {
    if (!canvas.isConnected || renderer.getContext().isContextLost()) return;
    const delta = lastFrame == null ? 0 : Math.max(0, Math.min((time-lastFrame)/1000,.1));
    lastFrame = time;
    for (const pawn of podiumPawns) {
      if (!pawn.animation) continue;
      pawn.animation.play('Salute');
      pawn.animation.update(reduced ? 0 : delta);
    }
    if (arrow) {
      camera.updateMatrixWorld();
      arrow.update(camera,mine.animation,mine.model,.85*mine.scale);
    }
    if (!reduced) awards.forEach((cup,index) => { cup.rotation.y = Math.sin(time*.0016+index)*.36; });
    renderer.render(scene,camera);
  };
  const resize = new ResizeObserver(([entry]) => {
    const {width,height} = entry.contentRect;
    if (!width || !height) return;
    const aspect = width/height;
    const vertical = Math.max(1.94,3.5/aspect);
    Object.assign(camera,{left:-vertical*aspect,right:vertical*aspect,top:vertical,bottom:-vertical});
    camera.updateProjectionMatrix();
    renderer.setSize(width,height,false);
    renderFrame(0);
  });
  canvas.addEventListener('webglcontextlost',event => {
    event.preventDefault();
    container.classList.remove('has-podium-3d');
  });
  canvas.addEventListener('webglcontextrestored',() => container.classList.add('has-podium-3d'));
  container.append(canvas);
  container.classList.add('has-podium-3d');
  resize.observe(container);
  if (!reduced) renderer.setAnimationLoop(renderFrame);
  else for (const pawn of podiumPawns) pawn.ready?.then(() => renderFrame(0));
  return {dispose() {
    resize.disconnect();
    renderer.setAnimationLoop(null);
    arrow?.dispose();
    for (const pawn of podiumPawns) pawn.dispose?.();
    scene.traverse(model => {
      model.material?.map?.dispose();
      model.geometry?.dispose();
      model.material?.dispose();
    });
    renderer.dispose();
    renderer.forceContextLoss();
  }};
}
