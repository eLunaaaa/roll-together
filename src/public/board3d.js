import * as T from '/three.module.js';

const skins = {lime:0xbfe36e, berry:0xf19ab8, peach:0xffce68, blue:0x8bd7f1};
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
function token(scene,color) {
  const model = new T.Group();
  scene.add(model);
  ball(model,color,0,.51,0,.39,.39,.33);
  const left = ball(model,0x405246,-.18,.15,0,.13,.12,.18);
  const right = ball(model,0x405246,.18,.15,0,.13,.12,.18);
  for (const x of [-.13,.13]) {
    ball(model,0x294138,x,.58,.294,.044,.062,.038);
    ball(model,0xf8b0a0,x*1.66,.46,.267,.055,.027,.029);
  }
  ball(model,0x518d4f,.03,.91,0,.12,.17,.06).rotation.z = -.5;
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
    const elapsed = Math.max(0,time-started);
    const walkingEnd = pending ? rollDuration+(pending.to-pending.from)*stepDuration : 0;
    const following = pending && elapsed < walkingEnd+focusHold;
    const rolling = following && !reduceMotion.matches && elapsed < rollDuration;
    const actor = following ? pending.name : viewer;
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
      pawn.model.position.x += (index % 2 ? .24 : -.24);
      pawn.model.position.z += index < 2 ? -.18 : .20;
      const swing = travelling ? Math.sin(fraction*Math.PI*2)*.095 : 0;
      pawn.left.position.z = swing;
      pawn.right.position.z = -swing;
      if (travelling && fraction > 0) {
        const direction = destination.clone().sub(points[current]);
        pawn.model.rotation.y = Math.atan2(direction.x,direction.z);
        pawn.model.position.y += Math.sin(fraction*Math.PI)*.13;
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
      projected.y += 1.16;
      projected.project(camera);
      const visible = Math.abs(projected.x)<.96 && Math.abs(projected.y)<.91;
      label.hidden = !visible;
      if (visible) {
        const stacked = state.players.slice(0,index).filter(other => pawns.get(other.name).model.position.distanceTo(model.position)<.92).length;
        label.style.left = (projected.x*.5+.5)*100 + '%';
        label.style.top = (projected.y*-.5+.5)*100 + '%';
        label.style.marginTop = -stacked*18 + 'px';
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
        pawns.set(player.name,{...token(scene,skins[player.avatar]),label});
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
      scene.traverse(model => {
        model.geometry?.dispose();
        model.material?.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
