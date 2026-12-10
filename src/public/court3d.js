/**
 * Kenney Platformer Kit의 지형과 소품으로 3D 보드를 조립한다.
 * 서버의 보드 경로와 상점 칸을 그대로 쓰며 GLB가 도착하면 임시 발판을 텍스처 지형으로 교체한다.
 */
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {createShop} from './shop3d.js';
import { courseFor } from './arenas.js';

const fields = {
  island:{
    terrain:'block-grass-large', props:[
      ['tree',-4.86,-2.65,1.38], ['tree',-2.85,-2.78,1.02],
      ['tree',1.5,-2.72,1.40], ['tree',4.65,-2.72,1.1],
      ['hedge',-.46,-2.86,1.5], ['flowers',-4.65,2.70,.65],
      ['flowers-tall',-2.33,2.81,.61], ['mushrooms',.61,2.68,.64],
      ['flowers',2.63,2.73,.59], ['rocks',4.63,2.6,.70], ['plant',-4.7,.51,.60],
      ['chest',4.28,-2.5,.61], ['fence-rope',0,2.93,1.56],
    ],
  },
  meadow:{
    terrain:'block-snow-low-large', props:[
      ['tree-pine-snow',-4.85,-2.49,1.43], ['tree-pine-snow-small',-3.38,-2.67,.96],
      ['tree-snow',-1.79,-2.61,1.24], ['tree-pine-snow',.97,-2.64,1.29],
      ['tree-pine-snow',4.72,-2.64,1.44], ['tree-pine-snow-small',3.38,-2.76,.83],
      ['jewel',-4.42,2.61,.48], ['jewel',-2.11,2.58,.48],
      ['jewel',1.83,2.66,.49], ['rocks',.57,-2.69,.62],
      ['fence-low-straight',.19,2.88,1.40], ['chest',4.30,2.62,.60],
    ],
  },
};

/**
 * 보드의 열과 행을 말이 디딜 3D 좌표로 변환한다.
 * @param {[number,number]} grid 경로의 열과 행.
 * @returns {T.Vector3} 월드 좌표의 발판 중심과 표면 높이.
 */
export const arenaPoint = ([x,z]) => new T.Vector3((x-2.5)*1.60,.30,(z-1)*1.66);

// 한 장의 텍스처와 메시로 같은 장면의 칸 번호 또는 시상대 명패를 그린다.
/**
 * 명패의 텍스트를 공유 텍스처로 만들고 장면에 배치한다.
 * @param {import("three").Scene} scene 명패를 추가할 장면.
 * @param {{text:string,x:number,y:number,z:number,width:number,height:number}[]} labels 텍스트, 세계 좌표와 평면 크기. 경로 길이에 따라 텍스처 행 수를 늘린다.
 * @param {boolean} faceUp 바닥에 눕혀 그릴지 여부. false면 정면을 향한다.
 */
export function addLabels(scene, labels, faceUp) {
  const cell = 128;
  const columns = 4;
  const canvas = document.createElement('canvas');
  const rows=Math.max(1,Math.ceil(labels.length/columns));
  canvas.width=columns*cell;canvas.height=rows*cell;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const parts = labels.map(({text,x,y,z,width,height,color},i) => {
    const column = i % columns, row = Math.floor(i / columns);
    const cx = (column + .5) * cell, cy = (row + .5) * cell;
    if (faceUp) {
      ctx.fillStyle = color ?? '#fff0d5';
      ctx.beginPath();
      ctx.roundRect(cx-57,cy-37,114,74,20);
      ctx.fill();
    }
    ctx.fillStyle = faceUp ? '#65546f' : '#3a304c';
    ctx.font = 'bold ' + (faceUp ? (text.length > 1 ? 49 : 60) : 86) + 'px system-ui, sans-serif';
    ctx.fillText(text,cx,cy+3);
    const geometry = new T.PlaneGeometry(width,height);
    const uv = geometry.attributes.uv;
    for (let j=0;j<uv.count;j++) uv.setXY(j,(column+uv.getX(j))/columns,1-(row+1-uv.getY(j))/rows);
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
 * 진행 경로와 장식에 사용할 모델 이름, 위치와 폭을 만든다.
 * @param {object} field 잔디 또는 눈 경기장의 텍스처 지형과 소품.
 * @param {T.Vector3[]} points 서버 경로의 3D 좌표.
 * @param {number[]} shopIndices 상점 칸 인덱스.
 * @returns {{name:string,x:number,z:number,y:number,width:number,height?:number,depth?:number,angle:number}[]} 배치할 요소.
 */
function layout(field,points,shopIndices) {
  const pieces = [];
  // 경로 전체 바깥까지 지형을 깐다. 종전 5×3 고정 지형 때문에 긴 경로가 공중에 뜨는 것을 방지한다.
  const xs=points.map(p=>p.x),zs=points.map(p=>p.z);
  for(let x=Math.min(...xs)-1;x<=Math.max(...xs)+1;x+=2.12){
    for(let z=Math.min(...zs)-2;z<=Math.max(...zs)+2;z+=2.12){
      pieces.push({name:field.terrain,x,z,y:-.78,width:2.12,height:.84,depth:2.12,angle:0});
    }
  }
  // 길 양쪽의 장식은 발판과 상점의 보행 영역을 비워 둔다.
  for(let i=0;i<points.length;i+=7){
    const point=points[i];
    const [name,,,width]=field.props[Math.floor(i/7)%field.props.length];
    const x=point.x+(point.x<3?-2:2),z=point.z;
    if(points.every(p=>Math.hypot(p.x-x,p.z-z)>1.2)&&shopIndices.every(j=>Math.hypot(points[j].x-x,points[j].z-z)>2.5))
      pieces.push({name,x,z,y:.06,width,angle:0});
  }
  points.forEach((point,index) => {
    if (index>0) {
      const previous=points[index-1];
      const vertical=point.x===previous.x;
      pieces.push({name:'platform',x:(point.x+previous.x)/2,z:(point.z+previous.z)/2,
        y:.068,width:vertical?.43:1.46,height:.125,depth:vertical?1.52:.43,angle:0});
    }
    pieces.push({name:'platform',x:point.x,z:point.z,y:.06,width:1.46,height:.24,depth:1.47,angle:0});
  });
  const start=points[0], finish=points.at(-1);
  pieces.push({name:'sign',x:start.x-.52,z:start.z-.59,y:.13,width:.32,angle:.12});
  pieces.push({name:'flag',x:finish.x+.52,z:finish.z-.57,y:.19,width:.47,angle:0});
  pieces.push({name:'coin-gold',x:finish.x+.73,z:finish.z+.37,y:.06,width:.29,angle:.24});
  return pieces;
}

/**
 * 원본 glTF의 피벗과 크기를 읽어 모델을 지정한 바닥 높이에 조립한다.
 * @param {T.Group} parent 텍스처 보드 그룹.
 * @param {T.Object3D} template GLB 장면 루트.
 * @param {object} piece layout이 반환한 한 요소.
 */
function addPiece(parent,template,piece) {
  const box = new T.Box3().setFromObject(template);
  const center = box.getCenter(new T.Vector3());
  const size = box.getSize(new T.Vector3());
  const scale = piece.width / size.x;
  const model = template.clone();
  model.scale.set(scale,piece.height ? piece.height/size.y : scale,piece.depth ? piece.depth/size.z : scale);
  model.rotation.y = piece.angle;
  center.y=box.min.y;
  model.position.set(piece.x,piece.y,piece.z)
    .sub(center.multiply(model.scale).applyAxisAngle(new T.Vector3(0,1,0),piece.angle));
  parent.add(model);
}

/**
 * 그룹 안의 원본 GLB 메시·재질과 텍스처를 한 번씩 해제한다.
 * @param {T.Object3D[]} roots 사용이 끝난 로드 결과 또는 임시 그룹.
 */
function releaseAssets(roots) {
  const geometries=new Set(), materials=new Set(), textures=new Set();
  for (const root of roots) root.traverse(part => {
    if (!part.isMesh) return;
    geometries.add(part.geometry);
    for (const material of [].concat(part.material)) {
      materials.add(material);
      if (material.map) textures.add(material.map);
    }
  });
  for (const resource of [...geometries,...materials,...textures]) resource.dispose();
}

/**
 * 보드를 조립하고 3D 발판과 비동기 텍스처 로딩 결과를 제공한다.
 * @param {T.Scene} scene 연결할 장면.
 * @param {string} id arenas에 등록된 경기장 ID.
 * @param {boolean} [minigames=true] 미니게임 칸 표시 여부.
 * @param {object} [course] 서버와 공유하는 경로·상점·미니게임 배치.
 * @returns {{points:T.Vector3[],ready:Promise<boolean>,update:Function,dispose:Function}} 보드 좌표, NPC 프레임 갱신과 자원 수명.
 */
export function buildArena(scene,id,minigames=true,course=courseFor({players:Array(4)})) {
  const points = course.route.map(arenaPoint);
  const pieces = layout(fields[id],points,course.shops);
  // 네 방향 후보 중 다른 발판에서 가장 먼 곳에 상점을 둔다. 모서리에서도 길을 막지 않는다.
  const shopAngles=new Map(course.shops.map(index=>{
    const point=points[index];
    const candidates=[0,Math.PI/2,Math.PI,-Math.PI/2].map(angle=>{
      const x=point.x-Math.sin(angle)*1.9,z=point.z-Math.cos(angle)*1.9;
      return {angle,clearance:Math.min(...points.filter((_,i)=>i!==index).map(p=>Math.hypot(p.x-x,p.z-z)))};
    }).sort((a,b)=>b.clearance-a.clearance);
    return [index,candidates[0].angle];
  }));
  const shops=course.shops.map(index=>createShop(scene,points[index],id,shopAngles.get(index)));
  const root = new T.Group();
  const temporary = new T.Group();
  scene.add(root,temporary);
  const platform = new T.BoxGeometry(1.46,.24,1.47);
  const material = new T.MeshStandardMaterial({color:id==='meadow'?0xc1ddeb:0xa7d693,roughness:.84});
  for (const point of points) {
    const tile = new T.Mesh(platform,material);
    tile.position.copy(point);
    tile.position.y -= .12;
    temporary.add(tile);
  }
  addLabels(scene,points.map((point,index) => ({
    text:index===0?'출발':index===points.length-1?'결승':course.shops.includes(index)?'상점':course.gambling.includes(index)?'행운':minigames&&course.minigames.includes(index)?'게임':String(index+1),
    color:course.gambling.includes(index)?'#ffe08a':minigames&&course.minigames.includes(index)?'#dccbff':undefined,
    x:point.x,y:.307,z:point.z+.34,width:.57,height:.57,
  })),true);

  const loader = new GLTFLoader();
  const models = [...new Set(pieces.map(piece=>piece.name))];
  let disposed = false;
  let templates = [];
  const ready = Promise.allSettled(models.map(async name => [name,(await loader.loadAsync('/kenney-kit/'+name+'.glb')).scene])).then(results => {
    const assets = new Map(results.filter(result => result.status==='fulfilled').map(result=>result.value));
    templates = [...assets.values()];
    if (disposed || assets.size!==models.length) {
      releaseAssets(templates);
      templates = [];
      return false;
    }
    for (const piece of pieces) addPiece(root,assets.get(piece.name),piece);
    root.name = 'kenney-'+id;
    temporary.removeFromParent();
    releaseAssets([temporary]);
    return true;
  });
  return {
    points,ready,shopAngles,
    /** 모든 상점 NPC의 대기 모션을 프레임 시간으로 갱신한다. */
    update(time){shops.forEach(shop=>shop.update(time));},
    /** 화면이 바뀌는 경우 현재와 뒤늦게 도착하는 에셋을 해제한다. */
    dispose() {
      disposed=true;
      shops.forEach(shop=>shop.dispose());
      root.removeFromParent();
      if (temporary.parent) {
        temporary.removeFromParent();
        releaseAssets([temporary]);
      }
      releaseAssets(templates);
      templates=[];
    },
  };
}
