/**
 * 경기장 배경, 경로 발판, 결승 장식을 조립한다.
 * 같은 색의 고정 도형은 합쳐서 그린다. 3D 보드와 시상대는 공통 텍스처에 번호를 그려 사용한다.
 */
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { arenas } from './arenas.js';

const gold = 0xe7b761;
const stone = 0xe7ce9e;
const wheel = Math.PI * 2;
/**
 * 논리 격자의 열·행 [x,z]를 3D 세계의 발판 높이와 중심으로 변환한다.
 * @param {[number,number]} grid 맵 격자 좌표.
 * @returns {import("three").Vector3} 발판 위 말의 시작 좌표.
 */
export const arenaPoint = ([x,z]) => new T.Vector3((x-2.5)*1.60,.30,(z-1)*1.66);

// All static pieces of one material share a draw call.
/**
 * 다른 장식 함수가 등록한 정적 도형을 색상별로 묶는다.
 * @param {import("three").Scene} scene 합친 메시가 들어갈 장면.
 * @returns {{box:Function,pillar:Function,gem:Function,finish:Function}} 도형 등록과 메시 합치기 API.
 */
function scenery(scene) {
  const batches = new Map();
  /**
   * geometry를 RGB color 묶음에 등록한다. x/y/z는 세계 좌표, rx/ry/rz는 라디안 회전이다. 인덱스를 풀고 월드 변환을 메시 정점에 적용한다.
   */
  function piece(geometry, color, x,y,z, rx=0,ry=0,rz=0) {
    const rotation = new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz));
    const matrix = new T.Matrix4().compose(new T.Vector3(x,y,z),rotation,new T.Vector3(1,1,1));
    if (!batches.has(color)) batches.set(color,[]);
    const triangles = geometry.index ? geometry.toNonIndexed() : geometry;
    triangles.applyMatrix4(matrix);
    batches.get(color).push(triangles);
    if (triangles !== geometry) geometry.dispose();
  }
  return {
    box:(color,x,y,z,w,h,d,rz=0) => piece(new T.BoxGeometry(w,h,d),color,x,y,z,0,0,rz),
    pillar:(color,x,y,z,t,b,h,n=12) => piece(new T.CylinderGeometry(t,b,h,n),color,x,y,z),
    gem:(color,x,y,z,r,h,rz=0) => {
      const geo = new T.OctahedronGeometry(r);
      geo.scale(1,h/r,1);
      piece(geo,color,x,y,z,0,.36,rz);
    },
    /**
     * 색상별 도형을 메시로 합쳐 장면에 추가하고 합치기 전의 도형을 해제한다.
     */
    finish() {
      for (const [color,parts] of batches) {
        const geo = mergeGeometries(parts);
        const model = new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness:.83}));
        scene.add(model);
        parts.forEach(part => part.dispose());
      }
    },
  };
}
/**
 * 장식 도구 s에 위치 x/z의 깃발을 등록한다. color는 천의 색상이다.
 */
function banner(s,x,z,color) {
  s.box(gold,x,1.93,z,1.06,.07,.08);
  s.box(color,x,1.57,z,.76,.66,.045);
  s.box(color,x,1.23,z,.53,.53,.04,Math.PI/4);
  s.box(gold,x,1.55,z+.031,.21,.21,.035,Math.PI/4);
}
/**
 * 장식 도구 s에 월드 좌표 x/z를 중심으로 성벽 망루를 등록한다.
 */
function turret(s,x,z) {
  s.pillar(0xbea68a,x,.90,z,.60,.68,2.05,8);
  s.pillar(stone,x,1.83,z,.68,.62,.32,8);
  for (let k=0;k<8;k++) {
    const a=wheel*k/8;
    s.box(stone,x+.51*Math.sin(a),2.10,z+.51*Math.cos(a),.25,.32,.25);
  }
  s.box(0x554955,x,1.28,z+.59,.12,.38,.04);
}
/**
 * 성 앞마당의 바닥, 성벽과 깃발을 장식 도구 s에 등록한다.
 */
function court(s) {
  s.box(0xac8c7b,0,-.40,0,11.7,.80,7.6);
  s.box(0xd6b88d,0,-.04,0,11.82,.21,7.7);
  s.box(0xf2dfb0,0,.04,0,11.64,.11,7.49);
  for (const x of [-4.98,4.98]) turret(s,x,-3.08);
  s.box(0xe3c899,0,.75,-3.27,9.8,1.46,.50);
  s.box(stone,0,1.51,-3.27,9.8,.16,.56);
  for (let i=-9;i<=9;i++) s.box(stone,i*.50,1.70,-3.27,.29,.36,.53);
  for (const x of [-3.5,0,3.5]) banner(s,x,-2.93,x ? 0xee7477 : 0x55aca2);
  for (const x of [-4.9,4.9]) {
    s.pillar(0x99744f,x,.24,2.86,.36,.31,.34);
    s.pillar(0x3a7867,x,.83,2.86,.10,.45,.98,8);
    s.pillar(0x60a486,x,1.22,2.86,.02,.32,.61,8);
  }
  for (const x of [-2.2,-.65,1,2.6]) {
    s.box(0xb17862,x,.108,3.29,1.38,.035,.07);
    s.box(0xc79b70,x,.108,-2.52,1.38,.035,.07);
  }
}
/**
 * 반짝숲의 바닥, 나무와 수정을 장식 도구 s에 등록한다.
 */
function forest(s) {
  s.pillar(0x6d708e,0,-.55,0,6.9,5.8,.78,10);
  s.pillar(0x8e83ae,0,-.20,0,6.92,6.82,.22,10);
  s.pillar(0x7eb695,0,-.05,0,6.90,6.89,.12,10);
  for (const [x,z,h] of [[-4.9,-2.7,2.2],[-2.5,-3.1,2.8],[-1.6,-3.4,1.8],[1.1,-3.2,2],[4.9,-2.5,2.6],[-5.1,2.7,1.5],[1.9,3.2,1.2]]) {
    s.pillar(0x665364,x,h*.23,z,.11,.16,h*.46,8);
    s.pillar(0x479c80,x,h*.60,z,.05,h*.34,h*.71,9);
    s.pillar(0x73bf88,x,h*.91,z,.012,h*.25,h*.67,9);
  }
  for (const [x,z] of [[-4,2.7],[-1.3,-2.35],[2,-1.85],[5,-.30]]) {
    s.gem(0x9bd8e0,x,.37,z,.21,.50,-.18);
    s.gem(0xaf98db,x+.29,.20,z+.09,.14,.33,.34);
  }
  for (const [x,z] of [[-4.85,-.85],[-3.21,-2.42],[-2.8,.74],[.12,-1.85],[3.7,.53],[1.33,2.35]]) {
    for (const [dx,dz,h] of [[0,0,.18],[.2,.07,.12],[-.13,.16,.10]]) {
      s.pillar(0xf5d9b4,x+dx,h*.39,z+dz,.035,.045,h*.78,7);
      s.pillar(0xd97689,x+dx,h*.84,z+dz,.036,h*.67,h*.65,8);
    }
    s.gem(0x539777,x+.31,.12,z-.16,.066,.16,-.36);
  }
}
/**
 * 장식 도구 s에 월드 좌표 x/z의 결승 왕좌를 등록한다.
 */
function throne(s,x,z) {
  s.box(gold,x,.58,z,.82,.15,.61);
  s.box(0xdd6776,x,.70,z,.67,.18,.50);
  s.box(gold,x,1.03,z-.24,.73,.90,.12);
  s.box(0xe47883,x,1.05,z-.16,.55,.72,.08);
  for (const offset of [-.29,0,.29]) s.gem(gold,x+offset,1.53+(offset ? 0 : .10),z-.24,.105,.17);
  for (const side of [-1,1]) {
    s.box(gold,x+side*.38,.82,z,.11,.12,.60);
    s.box(0x7c574d,x+side*.31,.39,z,.11,.38,.43);
  }
}
/**
 * 장식 도구 s에 월드 좌표 x/z의 결승 수정 봉인을 등록한다.
 */
function seal(s,x,z) {
  s.pillar(0x454767,x,.29,z,.63,.73,.45,8);
  for (const side of [-1,1]) {
    s.pillar(0xb3b5cf,x+side*.51,.82,z,.12,.18,1.06,7);
    s.gem(0x98ede0,x+side*.51,1.42,z,.12,.19);
  }
  s.gem(0xc5a5ed,x,1.14,z,.30,.55);
}
// 한 장의 텍스처와 메시로 같은 장면의 칸 번호 또는 시상대 명패를 그린다.
/**
 * 명패의 텍스트를 공유 텍스처로 만들고 장면에 배치한다.
 * @param {import("three").Scene} scene 명패를 추가할 장면.
 * @param {{text:string,x:number,y:number,z:number,width:number,height:number}[]} labels 텍스트, 세계 좌표와 평면 크기. 최대 16개.
 * @param {boolean} faceUp 바닥에 눕혀 그릴지 여부. false면 정면을 향한다.
 */
export function addLabels(scene, labels, faceUp) {
  const cell = 128;
  const columns = 4;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = columns * cell;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const parts = labels.map(({text,x,y,z,width,height},i) => {
    const column = i % columns, row = Math.floor(i / columns);
    const cx = (column + .5) * cell, cy = (row + .5) * cell;
    ctx.fillStyle = faceUp ? '#65546f' : '#3a304c';
    ctx.font = 'bold ' + (text.length > 1 ? 63 : 86) + 'px system-ui, sans-serif';
    ctx.fillText(text,cx,cy+3);
    const geometry = new T.PlaneGeometry(width,height);
    const uv = geometry.attributes.uv;
    for (let j=0;j<uv.count;j++) uv.setXY(j,(column+uv.getX(j))/columns,1-(row+1-uv.getY(j))/columns);
    if (faceUp) geometry.rotateX(-Math.PI/2);
    return geometry.translate(x,y,z);
  });
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const mat = new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false});
  const labelsMesh = new T.Mesh(mergeGeometries(parts),mat);
  scene.add(labelsMesh);
  parts.forEach(part => part.dispose());
}
/**
 * 지정한 경기장을 조립하고 말 이동에 사용할 좌표를 구한다.
 * @param {import("three").Scene} scene 배경과 발판을 추가할 장면.
 * @param {string} id arenas.js에 등록된 경기장 ID.
 * @returns {import("three").Vector3[]} 출발부터 결승까지의 발판 중심.
 */
export function buildArena(scene,id) {
  const moon = id === 'meadow';
  const s = scenery(scene);
  if (moon) forest(s); else court(s);
  const path = arenas[id].route.map(arenaPoint);
  const last = path.at(-1);
  if (moon) seal(s,last.x+1.16,last.z); else throne(s,last.x+.18,last.z-.92);
  const rim = moon ? 0x867faa : 0xaa7954;
  path.forEach((p,i) => {
    if (i) {
      const prev=path[i-1];
      s.box(rim,(p.x+prev.x)/2,.13,(p.z+prev.z)/2,prev.x===p.x?.32:1.6,.12,prev.z===p.z?.32:1.66);
    }
    const color=i===0 ? 0x85bba2 : i===path.length-1 ? gold : moon ? 0xdcc9f0 : 0xf1d9ac;
    s.pillar(rim,p.x,.15,p.z,.64,.68,.19,8);
    s.pillar(color,p.x,.254,p.z,.62,.65,.09,8);
  });
  s.finish();
  addLabels(scene,path.map((p,i) => ({
    text:i === 0 ? '출발' : i === path.length-1 ? '결승' : String(i+1),
    x:p.x,y:.305,z:p.z,width:.76,height:.72,
  })),true);
  return path;
}
