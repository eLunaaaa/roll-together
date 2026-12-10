/**
 * 보드 상점의 가판대와 사용자 제공 Crow_rig NPC를 배치한다.
 * court3d가 생성·해제를 맡으며 GLB 지연 로딩 중에도 가판대는 유지한다.
 */
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

/**
 * 상점 칸 바깥쪽에 천막·진열대·까마귀를 만든다. 재질·메시는 이 인스턴스만 소유한다.
 * @param {T.Scene} scene 보드 장면.
 * @param {T.Vector3} point 상점 칸 중심.
 * @param {string} map 경기장 ID. 눈꽃 마을은 반대 방향의 바깥에 배치한다.
 * @param {number} [angle] 길 반대편을 향하는 가판대 회전(라디안).
 * @returns {{ready:Promise<boolean>,update:Function,dispose:Function}} 로딩 결과와 프레임/해제 함수.
 */
export function createShop(scene,point,map,angle=map==='meadow'?Math.PI:0){
  const root=new T.Group();root.name='crow-shop';
  root.position.set(point.x-Math.sin(angle)*1.9,.06,point.z-Math.cos(angle)*1.9);
  root.rotation.y=angle;
  scene.add(root);
  let disposed=false,crow;
  const wood=new T.MeshStandardMaterial({color:0xe8bb83,roughness:.85});
  const plum=new T.MeshStandardMaterial({color:0x51405c,roughness:.8});
  const pink=new T.MeshStandardMaterial({color:0xf477a5,roughness:.8});
  const cream=new T.MeshStandardMaterial({color:0xffe9ba,roughness:.8});
  /**
   * 가판대 부품을 만들고 root에 연결한다. 크기와 위치는 월드와 같은 단위다.
   * @param {number} w 폭. @param {number} h 높이. @param {number} d 깊이.
   * @param {number} x 좌우. @param {number} y 높이. @param {number} z 앞뒤.
   * @param {T.Material} mat 이 상점이 소유하는 재질.
   * @returns {T.Mesh} 추가한 상자.
   */
  function box(w,h,d,x,y,z,mat){
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),mat);
    mesh.position.set(x,y,z);root.add(mesh);return mesh;
  }
  box(1.65,.12,1.15,0,0,0,wood);
  box(1.5,.48,.45,0,.30,.36,plum);
  box(1.63,.10,.56,0,.59,.36,wood);
  for(const x of [-.75,.75])box(.07,1.88,.07,x,.97,-.30,wood);
  for(let i=0;i<6;i++){
    const panel=box(.29,.08,.95,(i-2.5)*.29,1.97,-.08,i%2?cream:pink);
    panel.rotation.x=.08;
    box(.29,.18,.07,(i-2.5)*.29,1.86,.395,i%2?cream:pink);
  }
  // 실제 아이템은 서버 목록에서 판매한다. 진열된 주사위는 상점 실루엣용 장식이다.
  for(const x of [-.48,.48]){
    const die=box(.20,.20,.20,x,.74,.38,cream);die.rotation.y=.3;
    const dot=new T.Mesh(new T.SphereGeometry(.025,8,6),plum);
    dot.position.set(x,.74,.485);root.add(dot);
  }
  const ready=new GLTFLoader().loadAsync('/npc/crow.glb').then(gltf=>{
    const model=gltf.scene;
    if(disposed){release(model);return false;}
    const bounds=new T.Box3().setFromObject(model);
    const size=bounds.getSize(new T.Vector3());
    const center=bounds.getCenter(new T.Vector3());
    const scale=1.25/size.y;
    model.scale.setScalar(scale);
    model.position.set(-center.x*scale,.12-bounds.min.y*scale,-.12-center.z*scale);
    crow=new T.Group();crow.add(model);root.add(crow);
    return true;
  }).catch(()=>false);
  return {ready,
    /** @param {number} time 경과 밀리초. 발밑을 고정한 채 작은 호흡을 더한다. */
    update(time){if(crow)crow.scale.y=1+Math.sin(time/700)*.008;},
    /** 늦게 로드된 자산을 포함해 이 상점의 렌더링 자원을 해제한다. */
    dispose(){disposed=true;root.removeFromParent();release(root);},
  };
}
/** @param {T.Object3D} root 사용이 끝난 모델. 공통 재질은 한 번만 해제한다. */
function release(root){
  const resources=new Set();
  root.traverse(o=>{if(o.isMesh){resources.add(o.geometry);[].concat(o.material).forEach(m=>{resources.add(m);if(m.map)resources.add(m.map);});}});
  resources.forEach(r=>r.dispose());
}
