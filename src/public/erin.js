/**
 * KayKit 리그 위에 에린 시안의 머리와 의상을 조립한다. 에린 전용 미리보기에서 사용한다.
 * GLB에서 리그와 클립을 읽고, 기본 자세의 장식을 해당 관절에 붙여 모션을 재생한다.
 */
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const animationFolder = '/assets/animations/kaykit/';
export const erinMotions = Object.freeze({
  Idle_A: '대기',
  Walking_A: '걷기',
  Jump_Full_Short: '점프',
  Throw: '주사위 던지기',
  PickUp: '아이템 줍기',
  Use_Item: '카드 사용',
  Interact: '문 열기',
  Lockpick: '자물쇠 따기',
  Cheering: '우승 환호',
});

const palette = {
  skin: 0xe5aa82, ear: 0xba715d, hair: 0x61392e, hairLight: 0x86503c,
  cloak: 0x1c6453, lining: 0x338578, tunic: 0x194653, fabric: 0xd6e7bf,
  leather: 0x5a3b32, boots: 0x34464b, gold: 0xe4b95c, bow: 0xad6744,
};

let assetsPromise;
/**
 * KayKit GLB에 들어 있는 리그와 공개 모션 클립을 모아 공유한다. 요청 실패 시 다음 호출에서 재시도한다.
 * @returns {Promise<{rig:import("three").Object3D,clips:Map}>} 리그와 모션 이름으로 조회하는 클립 맵.
 */
export function loadErinAssets() {
  if (!assetsPromise) {
    const loader = new GLTFLoader();
    const categories = ['General', 'MovementBasic', 'Simulation', 'Tools'];
    assetsPromise = Promise.all(categories.map(category =>
      loader.loadAsync(animationFolder + 'Rig_Medium_' + category + '.glb')
    )).then(([general, ...rest]) => ({
      rig: general.scene.getObjectByName('Rig_Medium'),
      clips: new Map([general, ...rest].flatMap(item => item.animations
        .filter(clip => Object.hasOwn(erinMotions, clip.name))
        .map(clip => [clip.name, clip]))),
    })).catch(error => {
      assetsPromise = undefined;
      throw error;
    });
  }
  return assetsPromise;
}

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
  const model = new T.Mesh(geometry, new T.MeshStandardMaterial({color, roughness: .82}));
  model.position.set(x, y, z);
  parent.add(model);
  return model;
}

/**
 * parent의 x/y/z 위치에 RGB color 구를 만들고 sx/sy/sz 배율로 늘린다.
 * @returns {import("three").Mesh} 장식에 사용할 타원형 메시.
 */
function oval(parent, color, x, y, z, sx, sy, sz) {
  const model = mesh(parent, new T.SphereGeometry(1, 20, 14), color, x, y, z);
  model.scale.set(sx, sy, sz);
  return model;
}

/**
 * parent 좌표의 start/end 두 점을 잇는 원기둥을 만든다. color는 색상, startRadius/endRadius는 두 끝의 반지름이다.
 * @returns {import("three").Mesh} 기울기까지 적용된 연결부.
 */
function link(parent, color, start, end, startRadius, endRadius) {
  const a = new T.Vector3(...start);
  const b = new T.Vector3(...end);
  const middle = a.clone().lerp(b, .5);
  const direction = b.sub(a);
  const model = mesh(parent, new T.CylinderGeometry(endRadius, startRadius, direction.length(), 12),
    color, middle.x, middle.y, middle.z);
  model.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), direction.normalize());
  return model;
}

/**
 * 2D 윤곽 points를 depth만큼 돌출하고 bevel만큼 모서리를 깎는다. parent는 부모, color는 색상, x/y/z는 부모 좌표다.
 * @returns {import("three").Mesh} 돌출한 장식 메시.
 */
function shaped(parent, color, points, depth, x, y, z, bevel = .012) {
  const shape = new T.Shape();
  shape.moveTo(...points[0]);
  for (const point of points.slice(1)) shape.lineTo(...point);
  shape.closePath();
  return mesh(parent, new T.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2,
  }), color, x, y, z);
}

/**
 * parent 좌표의 3D points를 지나가는 곡선에 radius 두께의 RGB color 관을 추가한다.
 * @returns {import("three").Mesh} 곡선 장식 메시.
 */
function curve(parent, color, points, radius) {
  const path = new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point)));
  return mesh(parent, new T.TubeGeometry(path, 24, radius, 8, false), color, 0, 0, 0);
}

/**
 * 머리 그룹 rig에 얼굴, 머리카락과 귀 장식을 추가한다.
 */
function makeHead(rig) {
  oval(rig, palette.hair, 0, 1.524, -.038, .236, .273, .200);
  oval(rig, palette.skin, 0, 1.493, .051, .205, .227, .174);
  for (const side of [-1, 1]) {
    const earShape = [[-.015,-.052],[.091,-.041],[.203,.112],[.058,.069],[-.025,.039]];
    shaped(rig, palette.skin, earShape.map(([x,y]) => [side*x,y]), .035,
      side*.163, 1.497, .005, .013);
    const innerShape = [[.021,-.027],[.080,-.021],[.163,.081],[.061,.044]];
    shaped(rig, palette.ear, innerShape.map(([x,y]) => [side*x,y]), .005,
      side*.163, 1.497, .042, .004);
    oval(rig, 0xffebd1, side * .077, 1.513, .203, .048, .034, .016);
    oval(rig, 0x2a564b, side * .077, 1.513, .217, .026, .029, .010);
    oval(rig, 0x20302f, side * .077, 1.513, .226, .012, .018, .006);
    oval(rig, 0xfffbee, side * .077 - .007, 1.525, .229, .006, .006, .003);
    const brow = oval(rig, palette.hair, side * .077, 1.562, .207, .049, .012, .010);
    brow.rotation.z = side * -.10;
  }
  oval(rig, 0xd59773, 0, 1.471, .219, .035, .036, .035);
  curve(rig, 0x8f4e40, [[-.035,1.419,.222],[0,1.411,.224],[.038,1.424,.221]], .007);
  const fringe = oval(rig, palette.hair, -.071, 1.659, .115, .151, .063, .093);
  fringe.rotation.z = .40;
  oval(rig, palette.hairLight, .098, 1.674, .068, .124, .055, .103).rotation.z = -.53;
  oval(rig, palette.hairLight, .184, 1.533, .086, .051, .136, .065).rotation.z = -.16;
  oval(rig, palette.hair, .08, 1.60, -.205, .098, .092, .083);
  oval(rig, palette.gold, .073, 1.568, -.239, .076, .039, .058);
  for (let index = 0; index < 4; index++) {
    const plait = oval(rig, index % 2 ? palette.hairLight : palette.hair,
      .082 + index * .026, 1.51 - index * .065, -.235 - index * .027, .073 - index * .01, .071, .052);
    plait.rotation.z = -.38;
  }
}

/**
 * 가슴 그룹 rig에 복장과 장비를 조립한다.
 */
function makeCostume(rig) {
  oval(rig, palette.skin, 0, 1.22, 0, .085, .09, .083);
  oval(rig, palette.tunic, 0, .951, 0, .241, .28, .154);
  oval(rig, palette.lining, 0, 1.122, .012, .254, .093, .174);
  shaped(rig, palette.fabric, [[-.105,.06],[.094,.06],[.025,-.067],[-.017,-.078]],
    .012, 0, 1.145, .153, .006);
  const strap = mesh(rig, new T.BoxGeometry(.038,.38,.022), palette.leather, .015,.936,.148);
  strap.rotation.z = -.55;
  const mantle = shaped(rig, palette.cloak, [[-.227,0],[.22,0],[.268,-.317],[.185,-.65],
    [0,-.73],[-.224,-.655],[-.27,-.30]], .029, 0, 1.166, -.124);
  mantle.rotation.x = .20;
  const trim = shaped(rig, palette.lining, [[-.23,0],[-.196,0],[-.205,-.30],
    [-.171,-.632],[-.224,-.655],[-.27,-.30]], .028, 0, 1.166, -.133, .005);
  trim.rotation.x = .20;
  oval(rig, palette.gold, -.123, 1.095, .166, .042, .044, .014);
  oval(rig, 0x60a387, -.123, 1.095, .179, .020, .024, .010);

  const bow = new T.Group();
  bow.position.set(.256, .88, -.246);
  bow.rotation.z = -.36;
  rig.add(bow);
  curve(bow, palette.bow, [[.03,-.37,0],[.126,-.23,0],[.155,0,0],[.126,.23,0],[.03,.37,0]], .022);
  link(bow, palette.fabric, [.03,-.37,0], [.03,.37,0], .004, .004);
  link(bow, palette.gold, [.155,-.057,0], [.155,.057,0], .025, .025);
  link(rig, palette.leather, [-.123,.607,-.212], [-.266,1.179,-.204], .068,.077);
  for (const x of [-.30, -.254, -.215]) {
    link(rig, palette.bow, [x,1.14,-.215], [x-.044,1.355,-.220], .009, .007);
    const feather = shaped(rig, palette.fabric, [[0,0],[.032,.040],[0,.105],[-.024,.068]],
      .008,x-.035,1.285,-.222,.004);
    feather.rotation.z = .19;
  }
}

/**
 * 기본 자세에 장식을 배치한 뒤 해당 뼈에 연결한다.
 * @param {import("three").Object3D} rig 복제한 에린 골격.
 */
function attachCostume(rig) {
  // Parts are drawn in the KayKit rest pose, then attached without shifting their placement.
  /**
   * 장식 그룹을 그린 뒤 기본 자세의 위치를 보존한 채 뼈에 붙인다.
   * @param {string} bone KayKit 뼈 이름.
   * @param {Function} draw 새 그룹에 장식을 추가하는 콜백.
   */
  function attach(bone, draw) {
    const part = new T.Group();
    rig.add(part);
    draw(part);
    rig.getObjectByName(bone).attach(part);
  }

  attach('head', makeHead);
  attach('chest', makeCostume);
  attach('spine', part => {
    oval(part, palette.tunic, 0, .655, 0, .202,.171,.134);
    oval(part, palette.leather, 0, .668, .011, .213,.045,.149);
    mesh(part, new T.BoxGeometry(.105,.069,.028), palette.gold, 0,.667,.157);
    mesh(part, new T.BoxGeometry(.055,.037,.031), palette.leather, 0,.667,.171);
  });
  for (const [side, suffix] of [[1, 'l'], [-1, 'r']]) {
    attach('upperarm' + suffix, part => {
      link(part, palette.tunic, [side*.217,1.105,0],[side*.465,1.105,-.014],.076,.058);
      oval(part, palette.lining, side*.243,1.112,0,.084,.083,.088);
    });
    attach('lowerarm' + suffix, part => {
      link(part, palette.skin, [side*.414,1.106,-.012],[side*.702,1.106,0],.060,.042);
      link(part, palette.leather, [side*.549,1.106,-.007],[side*.699,1.106,0],.060,.052);
      oval(part, palette.gold, side*.68,1.106,0,.024,.057,.057);
    });
    attach('hand' + suffix, part => {
      oval(part, palette.skin, side*.764,1.106,.006,.087,.049,.052);
      oval(part, palette.skin, side*.74,1.079,.047,.041,.035,.024);
    });
    attach('upperleg' + suffix, part => {
      link(part, palette.tunic, [side*.171,.566,0],[side*.171,.267,.008],.102,.068);
    });
    attach('lowerleg' + suffix, part => {
      link(part, palette.boots, [side*.171,.307,.008],[side*.171,.117,-.019],.069,.064);
      oval(part, palette.leather, side*.171,.267,.007,.074,.044,.076);
    });
    attach('foot' + suffix, part => {
      oval(part, palette.leather, side*.171,.092,.032,.080,.078,.124);
      oval(part, palette.boots, side*.171,.033,.065,.081,.026,.137);
    });
  }
}

/**
 * 공유 골격에서 개별 에린을 만들고 의상과 애니메이션 믹서를 연결한다.
 * @param {object} assets loadErinAssets가 돌려준 리그와 클립.
 * @returns {{model:import("three").Group,play:Function,update:Function,dispose:Function}} 모델과 모션 제어 API.
 */
export function createErin(assets) {
  const model = new T.Group();
  model.name = 'Erin';
  const rig = assets.rig.clone(false);
  // The animation files also contain a display mannequin. Erin uses only their bones.
  rig.add(assets.rig.getObjectByName('root').clone());
  model.add(rig);
  attachCostume(rig);

  const mixer = new T.AnimationMixer(rig);
  let current;
  return {
    model,
    /**
     * 이름으로 클립을 찾아 반복 또는 단발 모션으로 재생한다.
     * @param {string} name 모션 이름.
     * @param {object} [options] 속도 배율(speed), 반복(loop), 전환 시간(초, fade), 재시작 여부(restart).
     */
    play(name, {speed = 1, loop = true, fade = .12, restart = false} = {}) {
      const clip = assets.clips.get(name);
      if (!clip) throw new Error('Unknown Erin animation: ' + name);
      const action = mixer.clipAction(clip);
      if (current === action && !restart) return;
      if (current === action) current.stop();
      else if (current && fade) current.fadeOut(fade);
      else current?.stop();

      action.reset().setEffectiveWeight(1).setEffectiveTimeScale(speed);
      action.setLoop(loop ? T.LoopRepeat : T.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      if (current !== action && current && fade) action.fadeIn(fade);
      action.play();
      current = action;
      mixer.update(0);
    },
    /**
     * 프레임 간격 delta(초)만큼 믹서를 진행한다.
     */
    update(delta) {
      mixer.update(delta);
    },
    /**
     * 모션을 정지하고 믹서, 모델의 기하와 재질을 해제한다.
     */
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(rig);
      model.traverse(part => {
        part.geometry?.dispose();
        part.material?.dispose();
      });
    },
  };
}
