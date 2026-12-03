/**
 * 미니게임 무대 연출. 기존 Kenney 플랫폼·나무·상자·보석 GLB를 재사용하며 판정 상태를 3D로 표현한다.
 * practice.js가 매 프레임 상태를 전달한다. 이 모듈은 점수/충돌 판정을 바꾸지 않고 GPU 자원을 정리한다.
 */
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const loader=new GLTFLoader();
const templates=new Map();
const colors={
  'flag-call':[0xbde8fa,0x76bbba], 'crystal-mine':[0xd7d5ed,0x8f8ab0],
  'quick-catch':[0xc9f0eb,0x76bfc3], 'pose-photo':[0xf3dced,0xbf94c6],
  'tilt-putt':[0xd7edbd,0x8bbe72], 'meteor-run':[0x262b51,0x4f5f85],
  'rhythm-chop':[0xffe7be,0xd2a379], 'balance-stack':[0xcce5f5,0x9baad1],
  'hide-seek':[0xd6e9cf,0x98b684], 'snow-fight':[0xdbeff9,0xb4d5e6],
};
/** @param {string} name 파일명(확장자 제외). @returns {Promise<T.Group>} 읽기 전용 GLB 템플릿. 실패 항목은 재시도 가능하게 제거한다. */
function template(name){
  if(!templates.has(name))templates.set(name,loader.loadAsync('/kenney-kit/'+name+'.glb').then(g=>g.scene).catch(e=>{templates.delete(name);throw e;}));
  return templates.get(name);
}

/**
 * @param {T.Scene} scene 대상 장면. @param {number} height 캐릭터 기본 키.
 * @returns {object} update는 상태를 그리며 dispose는 이 장면이 소유한 자원만 해제한다.
 */
export function mountArenaScene(scene,height){
  const root=new T.Group();root.scale.setScalar(height);scene.add(root);
  let active,paint,closed=false,generation=0;
  const owned=[];
  /** 소품 변경/종료 시 직접 만든 지오메트리·재질만 해제한다. GLB 템플릿은 재사용한다. */
  function clear(){generation++;root.clear();for(const item of owned.splice(0))item.dispose();}
  /** @param {T.BufferGeometry} geometry 도형. @param {number} color RGB. @param {number[]} at 위치. @returns {T.Mesh} 장면 소유 메시. */
  function mesh(geometry,color,at){
    const material=new T.MeshStandardMaterial({color,roughness:.72});owned.push(geometry,material);
    const item=new T.Mesh(geometry,material);item.position.set(...at);root.add(item);return item;
  }
  /**
   * @param {string} name 기존 에셋. @param {number[]} at 위치. @param {number|number[]} size 최대 길이 또는 x/y/z 크기.
   * @returns {T.Group} 즉시 반환하는 자리. 늦게 로드된 이전 종목 자산은 장면에 붙이지 않는다.
   */
  function asset(name,at,size){
    const holder=new T.Group();holder.position.set(...at);root.add(holder);const stamp=generation;
    template(name).then(original=>{
      if(closed||stamp!==generation)return;
      const clone=original.clone(true),box=new T.Box3().setFromObject(clone),extent=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
      const scale=Array.isArray(size)?new T.Vector3(...size).divide(extent):new T.Vector3().setScalar(size/Math.max(extent.x,extent.y,extent.z));
      clone.scale.multiply(scale);clone.position.sub(new T.Vector3(center.x,box.min.y,center.z).multiply(scale));
      holder.add(clone);
    }).catch(()=>{holder.userData.loadFailed=true;});
    return holder;
  }
  /** @param {string} id 종목 ID. @returns {Function} 상태와 ms 시각으로 소품 위치/색을 갱신하는 함수. */
  function build(id){
    const palette=colors[id]??colors['flag-call'];
    scene.background.setHex(palette[0]);
    scene.fog=new T.Fog(palette[0],height*5,height*12);
    const snow=id==='snow-fight';
    asset('platform',[0,-.18,-.25],[3.3,.18,2.0]);
    const floor=mesh(new T.CylinderGeometry(1.65,1.65,.04,64),palette[1],[0,-.035,-.25]);floor.scale.z=.67;
    for(const side of [-1,1]){
      if(id==='meteor-run'||id==='crystal-mine')asset('rocks',[side*1.12,0,-.82],.55);
      else asset(snow?'tree-pine-snow-small':'tree-pine-small',[side*1.12,0,-.82],.85);
    }
    if(id==='crystal-mine')asset('jewel',[.98,.04,-.45],.25);
    if(id==='quick-catch')asset('fence-rope',[0,0,-.93],[1.5,.32,.08]);
    if(id==='pose-photo'){
      for(const x of [-.9,.9])asset('flag',[x,0,-.68],.65);
    }
    if(id==='meteor-run'){
      const rock=asset('rocks',[0,.06,-1],.24);
      const shadow=mesh(new T.CircleGeometry(.18,28),0x344264,[0,.005,0]);shadow.rotation.x=-Math.PI/2;
      for(const x of [-1.2,-.6,0,.6,1.2]){
        const strip=mesh(new T.BoxGeometry(.012,.006,1.8),0x9baccb,[x,.005,-.2]);strip.material.transparent=true;strip.material.opacity=.35;
      }
      return s=>{rock.position.set((s.obstacle-.5)*2,.08,-1+s.phase*1.35);rock.rotation.y=s.elapsed/400;shadow.position.set(rock.position.x,.005,rock.position.z);};
    }
    if(id==='rhythm-chop'){
      asset('crate',[-.58,0,0],[1.2,.34,.45]);
      const target=mesh(new T.BoxGeometry(.39,.012,.5),0xffe48e,[-.4,.35,0]);
      const fruit=mesh(new T.SphereGeometry(.1,20,14),0xf68765,[-1,.45,0]);
      const leaf=mesh(new T.BoxGeometry(.09,.025,.05),0x538659,[-1,.55,0]);
      return s=>{fruit.position.x=-1.05+s.phase;leaf.position.x=fruit.position.x;target.material.emissive.setHex(Math.abs(s.phase-.65)<.18?0x5b3704:0);};
    }
    if(id==='balance-stack'){
      const pile=new T.Group();pile.position.set(-.62,.04,0);root.add(pile);
      const tray=mesh(new T.CylinderGeometry(.36,.36,.055,32),0xf9dfae,[0,0,0]);pile.add(tray);
      const boxes=Array.from({length:10},(_,i)=>{const box=asset(i%2?'crate-item':'crate',[0,.03+i*.105,0],[.28,.1,.25]);pile.add(box);return box;});
      return s=>{pile.rotation.z=-s.balance*.45;boxes.forEach((box,i)=>{box.visible=i<s.score;});};
    }
    if(id==='hide-seek'||id==='snow-fight'){
      const count=id==='hide-seek'?4:3;
      const pads=Array.from({length:count},(_,i)=>{
        const x=(i-(count-1)/2)*.57;
        const pad=mesh(new T.CylinderGeometry(.23,.25,.04,32),0xd5d5db,[x,.015,.15]);
        if(!snow)asset('crate',[x,0,-.36],[.37,.43,.37]);
        return pad;
      });
      const snowball=snow?mesh(new T.SphereGeometry(.065,24,16),0xfffcf4,[0,.4,.35]):null;
      return s=>{
        pads.forEach((pad,i)=>{pad.material.color.setHex(i===s.lane?0xffd977:0xd5d5db);pad.material.emissive.setHex(i===s.lane?0x392603:0);});
        if(snowball){snowball.position.x=(s.lane-1)*.57+.18;snowball.scale.setScalar(.8+s.power*.25);snowball.visible=!s.submitted;}
      };
    }
    return ()=>{};
  }
  return {
    /** @param {string} id 종목. @param {object} state 판정 상태. @param {number} now 시각 ms. */
    update(id,state,now){if(id!==active){clear();active=id;paint=build(id);}if(state)paint(state,now);},
    /** 모든 비동기 부착을 차단하고 장면을 비운다. 공유 GLB 템플릿은 파괴하지 않는다. */
    dispose(){closed=true;clear();root.removeFromParent();scene.fog=null;},
  };
}
