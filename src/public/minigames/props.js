/**
 * 연습장 캐릭터 곁에 놓는 미니게임 소품. 종목이 바뀌면 이전 메시를 해제하고,
 * 판정 세션의 신호와 점수를 깃발·광석·낚시찌·카메라·그린 위에 표시한다.
 */
import * as T from 'three';

const skies = {
  'flag-call': 0xe6effa,
  'crystal-mine': 0xf1e4d6,
  'quick-catch': 0xe0f2ee,
  'pose-photo': 0xf4e2ef,
  'tilt-putt': 0xe4f1db
};

/**
 * @param {T.Scene} scene 연습장 장면. @param {number} height 내 캐릭터의 키(장면 단위).
 * @returns {object} update(id,state,aspect)로 표시하고 dispose()로 GPU 자원을 해제한다.
 */
export function mountProps(scene, height) {
  const root = new T.Group();
  scene.add(root);
  let active, paint;

  /** 종목이 소유한 도형과 재질을 각각 한 번 해제한다. */
  function clear() {
    root.traverse((node) => {
      node.geometry?.dispose();
      node.material?.dispose();
    });
    root.clear();
  }

  /** @param {T.BufferGeometry} geometry 도형. @param {number} color RGB. @param {number[]} at 소품 안의 위치. @returns {T.Mesh} 추가한 메시. */
  function mesh(geometry, color, at) {
    const item = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ color, roughness: 0.77, flatShading: true })
    );
    item.position.set(...at);
    root.add(item);
    return item;
  }

  /** @param {number} radius 반지름. @param {number} depth 높이. @param {number} color RGB. @param {number[]} at 위치. @returns {T.Mesh} 원통. */
  function disc(radius, depth, color, at) {
    return mesh(new T.CylinderGeometry(radius, radius, depth, 36), color, at);
  }

  /** @param {string} id 종목 ID. @returns {Function|undefined} 세션 상태에 맞춰 소품을 갱신하는 함수. */
  function build(id) {
    switch (id) {
      case 'flag-call': {
        disc(0.45, 0.12, 0x819bc2, [0, 0, 0]);
        const flags = [-0.22, 0.22].map((x, i) => {
          disc(0.024, 0.92, 0x554859, [x - 0.13, 0.46, 0]);
          return mesh(new T.BoxGeometry(0.3, 0.21, 0.045), i ? 0xf15062 : 0x397ddb, [x, 0.76, 0]);
        });
        return (state) => {
          flags[0].position.y = ['blue', 'both'].includes(state.signal) ? 0.79 : 0.33;
          flags[1].position.y = ['red', 'both'].includes(state.signal) ? 0.79 : 0.33;
        };
      }
      case 'crystal-mine': {
        disc(0.46, 0.13, 0x87716a, [0, 0, 0]);
        const gems = Array.from({ length: 8 }, (_, i) => {
          const angle = (i * Math.PI) / 4;
          const gem = mesh(new T.OctahedronGeometry(0.14), i % 2 ? 0x69dacf : 0x68a6dc, [
            0.29 * Math.cos(angle),
            0.17,
            0.27 * Math.sin(angle)
          ]);
          gem.scale.y = 1.55;
          gem.rotation.z = -0.35 * Math.cos(angle);
          return gem;
        });
        return (state) =>
          gems.forEach((gem, i) => {
            gem.visible = i >= state.score;
          });
      }
      case 'quick-catch': {
        disc(0.48, 0.14, 0x6aaba7, [0, 0, 0]);
        disc(0.44, 0.035, 0x87d9e4, [0, 0.08, 0]);
        const bobber = mesh(new T.SphereGeometry(0.105, 16, 12), 0xf95651, [0, 0.17, 0.03]);
        const stem = disc(0.025, 0.17, 0xffe9ba, [0, 0.28, 0.03]);
        return (state) => {
          // 입질이 오면 찌가 수면 아래로 잠긴다. 대기 중에는 작은 폭으로만 흔들린다.
          bobber.position.y = state.biting ? 0.065 : 0.18 + 0.028 * Math.sin(state.elapsed / 200);
          stem.position.y = bobber.position.y + 0.11;
        };
      }
      case 'pose-photo': {
        disc(0.29, 0.09, 0x976c98, [0, 0, 0]);
        disc(0.045, 0.46, 0x5e4a65, [0, 0.24, 0]);
        mesh(new T.BoxGeometry(0.63, 0.37, 0.23), 0xd486a4, [0, 0.58, 0]);
        mesh(new T.BoxGeometry(0.2, 0.07, 0.14), 0x704d70, [-0.12, 0.79, 0]);
        const lens = disc(0.125, 0.1, 0x3e4059, [0, 0.58, 0.15]);
        lens.rotation.x = Math.PI / 2;
        const lamp = mesh(new T.BoxGeometry(0.11, 0.07, 0.04), 0xffe0b5, [0.22, 0.68, 0.13]);
        return (state) => lamp.material.emissive.setHex(state.meter > 0.7 ? 0xffb048 : 0);
      }
      case 'tilt-putt': {
        const green = disc(0.58, 0.11, 0x8dc775, [0, 0, 0]);
        green.scale.z = 0.52;
        const hole = disc(0.076, 0.018, 0x365440, [0, 0.06, 0]);
        const ball = mesh(new T.SphereGeometry(0.055, 20, 16), 0xfffdf3, [0, 0.12, 0]);
        const pole = disc(0.012, 0.42, 0x584e48, [0, 0.27, -0.07]);
        const pennant = mesh(new T.BoxGeometry(0.14, 0.09, 0.02), 0xf7675b, [0, 0.42, -0.07]);
        return (state) => {
          hole.position.x = state.hole - 0.5;
          ball.position.x = state.ball - 0.5;
          pole.position.x = hole.position.x;
          pennant.position.x = pole.position.x + 0.07;
        };
      }
    }
  }

  return {
    /** @param {string} id 종목. @param {object} state 판정 상태. @param {number} aspect 무대 가로/세로 비율. */
    update(id, state, aspect) {
      if (id !== active) {
        clear();
        active = id;
        paint = build(id);
        scene.background.setHex(skies[id] ?? 0xe5e0f1);
      }
      if (!paint || !state) return;
      const compact = aspect < 1;
      root.position.set(-height * (compact ? 0.37 : 0.66), 0.04, height * 0.14);
      root.scale.setScalar(height * (compact ? 0.41 : 0.6));
      paint(state);
    },
    /** 연습장을 떠날 때 장면에서 소품을 제거한다. */
    dispose() {
      clear();
      root.removeFromParent();
    }
  };
}
