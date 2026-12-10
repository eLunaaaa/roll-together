/**
 * 주사위 입력창의 1인칭 3D 화면. 현재 보드 위치에서 양손과 들고 있는 주사위를 그린다.
 * 방 옵션에 따라 미니게임 칸을 표시하고 입력 높이로 손을 함께 움직이고, iframe 종료 시 렌더러와 경기장 자원을 해제한다.
 */
import * as T from 'three';
import { makeDie } from './board3d.js';
import { buildArena } from './court3d.js';
import { champions } from './characters.js';

/**
 * 카메라 앞의 손과 주사위, 배경 보드를 만든다.
 * @param {HTMLElement} container 캔버스를 붙일 영역.
 * @param {{map:string,avatar:string,position:number,minigames?:boolean,course?:object}} options 방의 맵·캐릭터·위치·미니게임 칸 사용 여부.
 * @returns {{setHeight:Function,throwPreview:Function,reset:Function,dispose:Function}} 손 높이·연습 던지기·초기화·자원 해제 API.
 */
export function createDiceView(container,{map,avatar,position,minigames=true,course}) {
  const renderer = new T.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene();
  scene.background = new T.Color(map==='meadow'?0xcde4f8:0xc9eee8);
  scene.add(new T.HemisphereLight(0xfff7de,0x86a993,2.3));
  const light = new T.DirectionalLight(0xfff3df,2);
  light.position.set(-3,7,5);
  scene.add(light);
  const arena = buildArena(scene,map,minigames,course);
  const start = arena.points[Math.min(position,arena.points.length-1)];
  const camera = new T.PerspectiveCamera(56,1,.05,50);
  camera.position.copy(start).add(new T.Vector3(0,1.1,1.1));
  camera.lookAt(start.clone().add(new T.Vector3(0,.55,-1.4)));
  scene.add(camera);
  const hands = new T.Group();
  hands.position.set(0,-.20,-.82);
  camera.add(hands);
  const die = makeDie(hands);
  die.model.scale.setScalar(.36);
  die.model.position.y = .09;
  die.model.rotation.set(.1,.27,-.07);
  const suit = new T.MeshStandardMaterial({color:champions[avatar].color,roughness:.85});
  const glove = new T.MeshStandardMaterial({color:0xf5f0e5,roughness:.8});
  for (const side of [-1,1]) {
    const sleeve = new T.Mesh(new T.CapsuleGeometry(.10,.34,6,12),suit);
    sleeve.position.set(side*.34,-.27,.16);
    sleeve.rotation.set(.5,0,side*.4);
    hands.add(sleeve);
    const palm = new T.Mesh(new T.SphereGeometry(1,20,14),glove);
    palm.scale.set(.105,.105,.14);
    palm.position.set(side*.235,-.015,.025);
    hands.add(palm);
    const thumb = new T.Mesh(new T.SphereGeometry(1,16,12),glove);
    thumb.scale.set(.055,.08,.07);
    thumb.position.set(side*.16,-.025,.14);
    hands.add(thumb);
  }
  let target = 0, thrownAt;
  const observer = new ResizeObserver(([entry]) => {
    const {width,height} = entry.contentRect;
    if (!width || !height) return;
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    renderer.setSize(width,height,false);
  });
  container.append(renderer.domElement);
  observer.observe(container);
  renderer.setAnimationLoop(() => {
    hands.position.y = T.MathUtils.lerp(hands.position.y,-.20+target,.18);
    if (thrownAt !== undefined) {
      const t=Math.min(1,(performance.now()-thrownAt)/850);
      die.model.position.set(0,.09+Math.sin(t*Math.PI)*1.1,-t*2.4);
      die.model.rotation.set(t*6,t*4,t*2);
      die.model.visible=t<1;
    }
    renderer.render(scene,camera);
  });
  return {
    /** 정규화된 손 높이 입력을 화면에 보이는 작은 이동량으로 바꾼다. */
    setHeight(height) { target=T.MathUtils.clamp(height*.12,-.10,.15); },
    /** 서버와 독립적으로 주사위만 위·앞으로 던져 연습 성공을 보여준다. */
    throwPreview() { thrownAt=performance.now(); },
    /** 같은 카메라·WebGL 컨텍스트를 유지한 채 반복 연습을 위해 주사위를 손으로 돌린다. */
    reset() {
      thrownAt=undefined;target=0;
      die.model.visible=true;
      die.model.position.set(0,.09,0);
      die.model.rotation.set(.1,.27,-.07);
    },
    /** 크기 감시, 렌더 루프와 경기장·손의 GPU 자원을 정리한다. */
    dispose() {
      observer.disconnect();
      renderer.setAnimationLoop(null);
      arena.dispose();
      const materials=new Set();
      scene.traverse(part => {
        part.geometry?.dispose();
        for (const material of [].concat(part.material??[])) {
          materials.add(material);
          material.map?.dispose();
        }
      });
      for (const material of materials) material.dispose();
      renderer.dispose();
    },
  };
}
