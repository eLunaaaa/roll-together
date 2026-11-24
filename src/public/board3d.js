import * as T from '/three.module.js';
import { erinAvatar } from './characters.js';
import { createErin, loadErinAssets } from './erin.js';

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

function mesh(parent, geometry, color, x, y, z) {
  const model = new T.Mesh(geometry, new T.MeshStandardMaterial({color, roughness:.8}));
  model.position.set(x,y,z);
  parent.add(model);
  return model;
}
function ball(parent,color,x,y,z,sx,sy,sz) {
  const model = mesh(parent,new T.SphereGeometry(1,16,12),color,x,y,z);
  model.scale.set(sx,sy,sz);
  return model;
}
function cylinder(parent,color,x,y,z,top,bottom,height,sides=24) {
  return mesh(parent,new T.CylinderGeometry(top,bottom,height,sides),color,x,y,z);
}
const characterModels = {
  lime(model) {
    // 모모는 납작한 머리와 튀어나온 두 눈으로 알아볼 수 있다.
    const green = 0x7ab748;
    ball(model,green,0,.38,0,.32,.27,.28);
    ball(model,green,0,.65,.03,.44,.23,.32);
    ball(model,0xffe7a6,0,.34,.22,.22,.18,.09);
    for (const side of [-1,1]) {
      ball(model,green,side*.25,.82,.08,.17,.19,.17);
      ball(model,0xfff6dc,side*.25,.85,.207,.106,.11,.065);
      ball(model,0x303d30,side*.25,.86,.261,.045,.063,.028);
      ball(model,0xefad82,side*.31,.63,.256,.057,.036,.039);
    }
    ball(model,0x3f6332,0,.61,.345,.095,.021,.012);
    return {foot:0x538736,width:.21};
  },
  berry(model) {
    const pink = 0xf3bdc6;
    ball(model,pink,0,.43,0,.25,.34,.24);
    ball(model,pink,0,.79,.025,.32,.26,.28);
    for (const side of [-1,1]) {
      ball(model,pink,side*.15,1.10,0,.10,.29,.09).rotation.z = -side*.17;
      ball(model,0xc56c87,side*.16,1.12,.06,.047,.19,.036).rotation.z = -side*.17;
      ball(model,0x4a3043,side*.115,.82,.269,.038,.055,.024);
    }
    ball(model,0xffefe6,0,.73,.26,.105,.078,.068);
    ball(model,0xa04f71,0,.766,.318,.04,.023,.022);
    ball(model,0xffefe6,0,.35,-.23,.125,.125,.12);
    ball(model,0x943b61,0,.53,.211,.235,.085,.067);
    return {foot:0xd5869b,width:.14};
  },
  peach(model) {
    const orange = 0xe58c44;
    ball(model,orange,0,.42,0,.27,.32,.25);
    ball(model,orange,0,.74,.03,.34,.26,.29);
    for (const side of [-1,1]) {
      const ear = mesh(model,new T.ConeGeometry(.135,.33,4),0xb55f34,side*.22,1.006,.015);
      ear.rotation.z = -side*.23;
      ball(model,0x4b342e,side*.118,.78,.284,.036,.045,.023);
      ball(model,0xffedce,side*.107,.685,.281,.154,.097,.065);
    }
    ball(model,0x42332c,0,.703,.355,.053,.033,.033);
    ball(model,orange,.29,.37,-.22,.16,.15,.36).rotation.y = -.82;
    ball(model,0xffead1,.48,.39,-.39,.13,.125,.16).rotation.y = -.82;
    return {foot:0x865443,width:.145};
  },
  blue(model) {
    const navy = 0x405882;
    ball(model,navy,0,.49,0,.34,.44,.29);
    ball(model,0xfff2d8,0,.49,.222,.252,.34,.12);
    for (const side of [-1,1]) {
      ball(model,navy,side*.33,.47,.02,.11,.21,.098).rotation.z = side*.37;
      ball(model,0x253451,side*.097,.675,.326,.038,.05,.03);
    }
    const beak = mesh(model,new T.ConeGeometry(.07,.16,4),0xf4a53e,0,.59,.35);
    beak.rotation.x = Math.PI/2;
    ball(model,0x8ccbd6,0,.866,-.065,.255,.082,.226).rotation.z = -.16;
    ball(model,0xdf7761,.12,.912,-.084,.072,.062,.073);
    return {foot:0xf2a956,width:.14};
  },
  cat(model) {
    ball(model,0xa79bd0,0,.40,0,.24,.3,.26);
    ball(model,0xa79bd0,0,.73,.04,.33,.25,.27);
    for (const side of [-1,1]) {
      mesh(model,new T.ConeGeometry(.13,.31,4),0x8371ae,side*.21,.99,.04).rotation.z = -side*.18;
      ball(model,0x373044,side*.12,.77,.295,.046,.046,.028);
      ball(model,0xffeee8,side*.073,.67,.293,.078,.055,.047);
    }
    ball(model,0xb46383,0,.711,.332,.041,.025,.018);
    const tail = mesh(model,new T.TorusGeometry(.19,.055,10,18,Math.PI*1.65),0x8371ae,.26,.49,-.2);
    tail.rotation.z = -.65;
    return {foot:0x8371ae,width:.135};
  },
  bear(model) {
    ball(model,0x9c653f,0,.45,0,.34,.36,.27);
    ball(model,0xb67b4e,0,.79,.02,.37,.28,.27);
    for (const side of [-1,1]) {
      ball(model,0x9c653f,side*.29,1.005,0,.12,.12,.09);
      ball(model,0xe4a982,side*.29,1.005,.065,.075,.075,.04);
      ball(model,0x40352e,side*.123,.83,.269,.041,.05,.025);
    }
    ball(model,0xffdcac,0,.733,.259,.17,.106,.076);
    ball(model,0x4f3b31,0,.77,.321,.08,.043,.024);
    return {foot:0x875639,width:.17};
  },
  duck(model) {
    ball(model,0xf9db69,0,.38,-.05,.34,.26,.38);
    ball(model,0xf9db69,0,.703,.16,.25,.25,.25);
    for (const side of [-1,1]) {
      ball(model,0xeeb54a,side*.27,.41,-.08,.11,.16,.23);
      ball(model,0x484237,side*.1,.75,.375,.036,.048,.025);
    }
    ball(model,0xe99137,0,.66,.405,.15,.068,.135);
    ball(model,0xf9db69,0,.44,-.34,.14,.14,.19).rotation.x = -.5;
    return {foot:0xe99137,width:.16};
  },
  octopus(model) {
    ball(model,0xed877b,0,.51,0,.34,.37,.31);
    ball(model,0xe67b72,0,.209,0,.227,.13,.214);
    const arms = [];
    for (let index=0; index<8; index++) {
      const angle = (index+.5)*Math.PI/4;
      const root = new T.Group();
      root.position.set(Math.sin(angle)*.116,.185,Math.cos(angle)*.116);
      root.rotation.y = angle;
      model.add(root);
      const arm = ball(root,0xe67b72,0,0,.083,.083,.072,.174);
      arm.rotation.x = .18;
      arms.push(root);
    }
    for (const side of [-1,1]) {
      ball(model,0x532e43,side*.115,.57,.286,.043,.056,.025);
      ball(model,0xf8baaa,side*.18,.473,.263,.055,.031,.027);
    }
    ball(model,0x5b3744,0,.48,.31,.047,.024,.012);
    return {arms};
  },
};
function token(scene,avatar) {
  const model = new T.Group();
  scene.add(model);
  if (avatar === erinAvatar) {
    const pawn = {model};
    let disposed = false;
    pawn.ready = loadErinAssets().then(assets => {
      if (disposed) return;
      pawn.animation = createErin(assets);
      pawn.animation.model.scale.setScalar(.68);
      pawn.animation.play('Idle_A');
      model.add(pawn.animation.model);
    }).catch(error => {
      if (disposed) return;
      console.error('Could not load Erin animation assets', error);
      characterModels[avatar](model);
    });
    pawn.dispose = () => {
      disposed = true;
      pawn.animation?.model.removeFromParent();
      pawn.animation?.dispose();
    };
    return pawn;
  }
  const {foot,width,arms} = characterModels[avatar](model);
  if (arms) return {model,arms};
  const left = ball(model,foot,-width,.105,.065,.12,.085,.16);
  const right = ball(model,foot,width,.105,.065,.12,.085,.16);
  return {model,left,right};
}
function decorate(scene, meadow) {
  const grass = meadow ? 0xc4d874 : 0xa8d58c;
  const base = meadow ? 0xaf805e : 0x5b9e81;
  cylinder(scene,base,0,-.61,0,6.15,5.4,.95,56).scale.z=.65;
  cylinder(scene,grass,0,-.16,0,6.22,6.12,.34,56).scale.z=.65;
  for (const [x,z,height] of [[-4.55,-1.12,1],[4.5,-1.25,1.15],[-3.1,-2.65,.86],[3.05,2.45,.76]]) {
    cylinder(scene,0x9b6745,x,.4,z,.09,.13,.8);
    ball(scene,meadow?0x86ad49:0x56ad77,x,height,z,.4,.54,.4);
    ball(scene,meadow?0xa7c64d:0x76c783,x+.21,height-.13,z+.1,.29,.35,.32);
  }
  for (const [x,z] of [[-4.9,1],[-2.8,2.65],[1.7,-2.8],[5,.6],[-.7,2.9]]) {
    ball(scene,0x7ab478,x,.19,z,.3,.23,.28);
    for (let i=0;i<3;i++) ball(scene,i%2?0xf59f94:0xffdf62,x+i*.12-.12,.37,z,.063,.05,.06);
  }
}
function makeDie(scene) {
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

export function createBoardScene(map, route, viewer) {
  const meadow = map === 'meadow';
  const renderer = new T.WebGLRenderer({antialias:true,alpha:false});
  const canvas = renderer.domElement;
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    canvas.parentElement?.classList.remove('has-3d');
  });
  canvas.addEventListener('webglcontextrestored', () => canvas.parentElement?.classList.add('has-3d'));
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
  const scene = new T.Scene();
  scene.background = new T.Color(meadow ? 0xfeebbe : 0xbce6e4);
  const camera = new T.OrthographicCamera(-7,7,4,-4,.1,60);
  const cameraOffset = new T.Vector3(3.9,7.4,9);
  const cameraTarget = new T.Vector3();
  const projected = new T.Vector3();
  const overlay = document.createElement('div');
  overlay.className = 'board-overlay';
  const indicator = document.createElement('span');
  indicator.className = 'board-focus';
  overlay.append(indicator);
  scene.add(new T.HemisphereLight(0xfff7de,0x86a993,2.1));
  const sun = new T.DirectionalLight(0xfff3d5,2);
  sun.position.set(-4,8,5);
  scene.add(sun);
  decorate(scene,meadow);
  const points = route.map(([x,z]) => new T.Vector3((x-2.5)*1.42,.28,(z-1)*1.48));
  points.forEach(({x,y,z}, index) => {
    const top = index === 0 ? 0xb3e0f6 : index === points.length-1 ? 0xf28c8a : 0xffdc91;
    cylinder(scene,0xac8351,x,y-.17,z,.61,.67,.25);
    cylinder(scene,top,x,y-.07,z,.62,.64,.14);
    if (index === points.length-1) {
      cylinder(scene,0xfcf3db,x-.31,.66,z,.028,.028,.76,10);
      mesh(scene,new T.BoxGeometry(.31,.22,.035),0xe77072,x-.16,.95,z);
    }
  });
  const die = makeDie(scene);
  die.model.visible = false;
  die.model.quaternion.copy(die.orientations.get(1));
  const pawns = new Map();
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const rollDuration = 570;
  const stepDuration = 190;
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
  renderer.setAnimationLoop(time => {
    if (!state || !canvas.isConnected || renderer.getContext().isContextLost()) return;
    const delta = lastFrame == null ? 0 : Math.min((time-lastFrame)/1000, .1);
    const elapsed = Math.max(0,time-started);
    const walkingEnd = pending ? rollDuration+(pending.to-pending.from)*stepDuration : 0;
    const following = pending && elapsed < walkingEnd+focusHold;
    const rolling = following && !reduceMotion.matches && elapsed < rollDuration;
    const viewerFinished = state.players.find(player => player.name === viewer)?.position === points.length-1;
    const actor = following ? pending.name : viewerFinished ? state.players[state.turn].name : viewer;
    die.model.position.y = rolling ? .72 + Math.abs(Math.sin(elapsed/rollDuration * Math.PI * 2))*1.24 : .72;
    if (rolling) die.model.rotation.set(elapsed*.019,elapsed*.013,elapsed*.011);
    else die.model.quaternion.copy(die.orientations.get(state.roll?.value ?? 1));

    for (const [index,player] of state.players.entries()) {
      const pawn = pawns.get(player.name);
      const travelling = !reduceMotion.matches && pending?.name === player.name && elapsed < walkingEnd;
      const step = travelling ? Math.max(0,elapsed-rollDuration)/stepDuration + pending.from : player.position;
      const current = Math.floor(step);
      const fraction = step-current;
      const destination = points[Math.min(current+1, points.length-1)];
      pawn.model.position.copy(points[current]).lerp(destination,fraction);
      const crowd = state.players.length > 4;
      pawn.model.position.x += crowd ? (index % 4 - 1.5) * .31 : (index % 2 ? .24 : -.24);
      pawn.model.position.z += index < (crowd ? 4 : 2) ? -.22 : .22;
      const swing = travelling ? Math.sin(fraction*Math.PI*2)*.095 : 0;
      if (pawn.animation) {
        if (travelling && elapsed < rollDuration) {
          pawn.animation.play('Throw', {speed:2.4, loop:false, fade:.065});
        } else if (travelling) {
          pawn.animation.play('Walking_A', {speed:2.8, fade:.08});
        } else {
          pawn.animation.play('Idle_A');
        }
        pawn.animation.update(reduceMotion.matches ? 0 : delta);
      } else if (pawn.arms) {
        // 다리 끝만 움직이도록 몸 안에 고정된 뿌리를 회전한다.
        pawn.arms.forEach((root,index) => {
          root.rotation.x = (index % 2 ? -1 : 1) * swing * 1.6;
        });
      } else if (pawn.left) {
        pawn.left.position.z = .065 + swing;
        pawn.right.position.z = .065 - swing;
      }
      if (travelling && fraction > 0) {
        const direction = destination.clone().sub(points[current]);
        pawn.model.rotation.y = Math.atan2(direction.x,direction.z);
        if (player.avatar !== erinAvatar) pawn.model.position.y += Math.sin(fraction*Math.PI)*.13;
      } else pawn.model.rotation.y = .27;
    }
    const focus = pawns.get(actor)?.model;
    if (focus) {
      const target = projected.copy(focus.position);
      target.y = .5;
      // 시점은 높이를 고정해 캐릭터의 걸음에 맞춰 흔들리지 않게 한다.
      const blend = lastFrame == null || reduceMotion.matches ? 1 : 1-Math.exp(-Math.min(time-lastFrame,100)/165);
      cameraTarget.lerp(target,blend);
      camera.position.copy(cameraTarget).add(cameraOffset);
      camera.lookAt(cameraTarget);
      camera.updateMatrixWorld();
      if (focusName !== actor) {
        focusName = actor;
        indicator.textContent = actor === viewer ? '내 시점' : actor + '님 따라가는 중';
      }
    }
    lastFrame = time;

    die.model.visible = Boolean(following && elapsed < rollDuration+360);
    if (die.model.visible && focus) {
      const origin = points[pending.from];
      die.model.position.x = origin.x + .77;
      die.model.position.z = origin.z - .53;
    }
    for (const [index,player] of state.players.entries()) {
      const {model,label} = pawns.get(player.name);
      projected.copy(model.position);
      projected.y += player.avatar === 'berry' ? 1.50 : player.avatar === erinAvatar ? 1.42 : 1.27;
      projected.project(camera);
      const visible = Math.abs(projected.x)<.96 && Math.abs(projected.y)<.91;
      label.hidden = !visible;
      if (visible) {
        const stacked = state.players.slice(0,index).filter(other => pawns.get(other.name).model.position.distanceTo(model.position)<.92).length;
        label.style.left = (projected.x*.5+.5)*100 + '%';
        label.style.top = (projected.y*-.5+.5)*100 + '%';
        label.style.marginTop = -stacked*16 + 'px';
        label.classList.toggle('in-focus', player.name === actor);
      }
    }
    renderer.render(scene,camera);
  });
  return {
    attach(container) {
      resize.disconnect();
      container.append(canvas,overlay);
      if (!renderer.getContext().isContextLost()) container.classList.add('has-3d');
      resize.observe(container);
    },
    update(next, roll) {
      for (const player of next.players) {
        if (pawns.has(player.name)) continue;
        const label = document.createElement('span');
        label.className = 'board-name';
        label.textContent = player.name === viewer ? player.name + ' (나)' : player.name;
        overlay.append(label);
        pawns.set(player.name,Object.assign(token(scene,player.avatar),{label}));
      }
      state = next;
      if (roll) {
        pending = roll;
        started = performance.now();
      }
    },
    dispose() {
      resize.disconnect();
      renderer.setAnimationLoop(null);
      for (const pawn of pawns.values()) pawn.dispose?.();
      scene.traverse(model => {
        model.geometry?.dispose();
        model.material?.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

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

export function createPodiumScene(container,winners) {
  const renderer = new T.WebGLRenderer({antialias:true});
  const canvas = renderer.domElement;
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
  const scene = new T.Scene();
  scene.background = new T.Color(0x172f43);
  const camera = new T.OrthographicCamera(-4,4,2.6,-2.6,.1,50);
  camera.position.set(.35,3.45,10);
  camera.lookAt(0,1.08,0);
  scene.add(new T.HemisphereLight(0xffecb2,0x738ac3,2.5));
  const key = new T.DirectionalLight(0xfff0c0,2.5);
  key.position.set(-3,5,4);
  scene.add(key);
  cylinder(scene,0x365a61,0,-.17,0,3.46,3.56,.33,64).scale.z=.7;
  cylinder(scene,0x678986,0,-.015,0,3.26,3.28,.12,64).scale.z=.68;

  const metals = [0xf9be4f,0xc9dce6,0xd38e58];
  const heights = [1.22,.77,.49];
  const awards = [];
  const podiumPawns = [];
  for (const [index,player] of winners.entries()) {
    const x = winners.length === 2 ? [1.04,-1.04][index] : [0,-2.03,2.03][index];
    const height = heights[index];
    mesh(scene,new T.BoxGeometry(1.74,height,1.55),metals[index],x,height/2,0);
    mesh(scene,new T.BoxGeometry(1.78,.08,1.58),0xfff1d1,x,height+.035,0);
    const pawn = token(scene,player.avatar);
    podiumPawns.push(pawn);
    const character = pawn.model;
    character.position.set(x-.24,height+.075,.08);
    character.rotation.y = .13;
    const cup = trophy(scene,x+.40,height+.075,.50,metals[index]);
    if (index === 0) cup.scale.setScalar(1.24);
    awards.push(cup);
  }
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
      if (!pawn.animation || reduced) continue;
      pawn.animation.play('Cheering', {loop:false});
      pawn.animation.update(delta);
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
    for (const pawn of podiumPawns) pawn.dispose?.();
    scene.traverse(model => {
      model.geometry?.dispose();
      model.material?.dispose();
    });
    renderer.dispose();
    renderer.forceContextLoss();
  }};
}
