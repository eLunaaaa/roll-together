/**
 * 파티 종목 5개의 독립 판정 세션. practice.js가 전달한 Pose 화면 좌표를 어깨 폭 단위로
 * 해석하고, 목표·진행도와 성공 여부를 반환한다. 서버와 연습장이 같은 종목 목록을 읽는다.
 */

/** @param {number} value 임의의 실수. @returns {number} 0~1로 제한한 값. */
function fraction(value) {
  return Math.max(0, Math.min(1, value));
}

/**
 * @param {object[]} points 정규화 화면 좌표(아래쪽이 +y). 11·12는 어깨, 15·16은 손목이다.
 * @param {boolean} wrists 손목까지 필요한 종목인지 여부.
 * @returns {object|null} 어깨 너비 기준 왼손·오른손 높이, 어깨 경사와 포즈 특징. 신뢰도가 낮으면 null.
 */
function readPose(points, wrists) {
  const indices = wrists ? [11, 12, 15, 16] : [11, 12];
  for (const index of indices) {
    const point = points?.[index];
    if (!(point?.visibility >= 0.55) || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  }
  const [left, right] = [points[11], points[12]];
  const width = Math.abs(left.x - right.x);
  if (width < 0.045) return null;
  const tilt = (right.y - left.y) / width;
  if (!wrists) return { tilt };
  const [leftHand, rightHand] = [points[15], points[16]];
  return {
    tilt,
    left: (left.y - leftHand.y) / width,
    right: (right.y - rightHand.y) / width,
    spread: Math.abs(leftHand.x - rightHand.x) / width
  };
}

/**
 * @param {number} goal 성공에 필요한 횟수.
 * @param {boolean} wrists 손목 가시성 필요 여부.
 * @param {Function} play 종목별 규칙. (자세, 경과 ms, 상태)를 받아 안내 문구를 반환한다.
 * @param {boolean} continuous 연타 종목이면 득점 직후에도 시계와 다음 입력을 계속 받는다.
 * @returns {object} 독립 세션. 추적 공백에서는 이전 자세를 이어서 인정하지 않는다.
 */
function session(goal, wrists, play, continuous = false) {
  let last,
    feedback,
    pause = 0;
  const state = {
    score: 0,
    goal,
    elapsed: 0,
    hold: 0,
    holding: false,
    armed: false,
    cue: '카메라 준비',
    symbol: '◎',
    signal: '',
    meter: 0,
    ball: 0.5,
    hole: 0.5
  };
  return {
    state,
    /** @returns {boolean} 마지막 목표까지 성공했는지 여부. */
    get complete() {
      return state.score >= goal;
    },
    /** @param {object} frame 관절점과 단조 증가 시각(ms). @returns {string} 현재 신호·성공·복구 안내. */
    update({ points, now }) {
      if (this.complete) return '도전 성공!';
      const pose = readPose(points, wrists);
      const gap = now - last;
      if (!pose || !Number.isFinite(now) || gap > 500 || gap < 0) {
        state.holding = false;
        state.hold = 0;
        state.armed = false;
        state.biting = false;
        state.meter = 0;
        // 채굴은 남은 시간을 보존한다. 낚시·촬영은 새로 보인 자세에서 신호를 다시 보낸다.
        if (!continuous) state.elapsed = 0;
        state.cue = '자세를 맞춰 주세요';
        last = undefined;
        return wrists ? '양쪽 어깨와 손목이 보이게 앉아 주세요.' : '양쪽 어깨가 보이게 앉아 주세요.';
      }
      last = now;
      const dt = Number.isFinite(gap) ? gap : 0;
      if (pause > 0) {
        pause -= dt;
        return feedback;
      }
      const previousScore = state.score;
      const hint = play(pose, dt, state);
      if (this.complete) {
        state.cue = '도전 성공!';
        state.meter = 1;
        return state.cue;
      }
      if (state.retry || (!continuous && state.score !== previousScore)) {
        feedback = state.retry ? hint : '성공! 다음 목표를 준비하세요.';
        state.cue = state.retry ? '다시 도전' : '성공!';
        state.retry = false;
        pause = 550;
        return feedback;
      }
      return hint;
    }
  };
}

/** @param {object} pose 어깨 기준 손 높이. @returns {boolean} 왼손만 들었는지 여부. */
const leftUp = (pose) => pose.left > 0.25 && pose.right < -0.15;
/** @param {object} pose 어깨 기준 손 높이. @returns {boolean} 오른손만 들었는지 여부. */
const rightUp = (pose) => pose.right > 0.25 && pose.left < -0.15;
/** @param {object} pose 어깨 기준 손 높이. @returns {boolean} 양손이 모두 준비 위치인지 여부. */
const bothDown = (pose) => pose.left < -0.15 && pose.right < -0.15;

/**
 * @param {object} state 현재 세션. @param {boolean} matches 이번 프레임의 판정.
 * @param {number} dt 직전 프레임과의 간격(ms). @param {number} duration 필요한 유지 시간(ms).
 * @returns {boolean} 연속으로 맞은 두 프레임 사이의 시간만 합해 목표를 달성했는지 반환한다.
 */
function held(state, matches, dt, duration) {
  state.hold = matches && state.holding ? state.hold + dt : 0;
  state.holding = matches;
  state.meter = fraction(state.hold / duration);
  return state.hold >= duration;
}

/** @returns {object} 청·홍·양손 깃발 5개를 순서대로 맞히는 세션. 동일 신호는 350ms 유지해야 인정한다. */
function flags() {
  const calls = [
    ['청기 · 왼손', '⚑', leftUp],
    ['홍기 · 오른손', '⚐', rightUp],
    ['두 깃발 · 양손', '⚑⚐', (p) => p.left > 0.25 && p.right > 0.25],
    ['홍기 · 오른손', '⚐', rightUp],
    ['청기 · 왼손', '⚑', leftUp]
  ];
  return session(calls.length, true, (pose, dt, s) => {
    const [cue, symbol, matches] = calls[s.score];
    s.cue = cue;
    s.symbol = symbol;
    s.signal = ['blue', 'red', 'both', 'red', 'blue'][s.score];
    if (held(s, matches(pose), dt, 350)) {
      s.score++;
      s.holding = false;
    }
    return '깃발에 맞춰 손을 들고 잠깐 멈추세요.';
  });
}

/** @returns {object} 양손을 낮춘 준비 자세에서 좌우를 번갈아 들어 8초 안에 광석을 8번 캐는 세션. */
function mine() {
  return session(
    8,
    true,
    (pose, dt, s) => {
      s.symbol = '⛏';
      if (!s.started && !bothDown(pose)) {
        s.cue = '두 손 내리기';
        return '양손을 내리면 채굴을 시작해요.';
      }
      if (s.started) s.elapsed += dt;
      s.started = true;
      if (s.elapsed >= 8000) {
        s.score = 0;
        s.elapsed = 0;
        s.armed = false;
        s.started = false;
        s.cue = '다시 출발!';
        s.retry = true;
        return '시간이 끝났어요. 이번에는 왼손부터!';
      }
      if (bothDown(pose)) s.armed = true;
      const left = s.score % 2 === 0;
      s.cue = s.armed ? (left ? '왼손으로 캐기' : '오른손으로 캐기') : '두 손 내리기';
      if (s.armed && (left ? leftUp(pose) : rightUp(pose))) {
        s.score++;
        s.armed = false;
      }
      s.meter = 1 - s.elapsed / 8000;
      return '남은 시간 ' + ((8000 - s.elapsed) / 1000).toFixed(1) + '초';
    },
    true
  );
}

/** @returns {object} 입질 3회. 신호 전 들기·반응 제한시간 초과는 그 물고기부터 다시 시도한다. */
function fish() {
  const waits = [1400, 2100, 1650];
  return session(3, true, (pose, dt, s) => {
    if (!s.armed) {
      s.biting = false;
      s.cue = '낚싯대 내리기';
      s.symbol = '🎣';
      s.meter = 0;
      if (bothDown(pose)) {
        s.armed = true;
        s.elapsed = 0;
      }
      return '두 손을 낮추고 입질을 기다리세요.';
    }
    const wasBiting = s.elapsed >= waits[s.score];
    s.elapsed += dt;
    const bite = s.elapsed >= waits[s.score];
    s.biting = bite;
    s.cue = bite ? '지금! 낚아채기' : '입질을 기다려요';
    s.symbol = bite ? '🐟' : '🎣';
    s.meter = bite ? fraction(1 - (s.elapsed - waits[s.score]) / 900) : 0;
    if (s.elapsed > waits[s.score] + 900) {
      s.armed = false;
      s.retry = true;
      return '물고기가 달아났어요. 다시 던져 보세요.';
    }
    if (Math.max(pose.left, pose.right) > 0.25) {
      s.armed = false;
      if (!wasBiting) {
        s.retry = true;
        return '조금 빨랐어요. 신호가 뜬 다음에 올려요.';
      }
      s.score++;
      return '잡았다!';
    }
    return bite ? '한 손을 어깨 위로!' : '찌가 움직이면 손을 올리세요.';
  });
}

/** @returns {object} 셔터가 닫히는 순간의 자세만 검사한다. 실패하면 같은 포즈부터 재촬영한다. */
function photo() {
  const shots = [
    ['만세', '🙌', (p) => Math.min(p.left, p.right) > 0.35],
    ['양팔 옆으로', '↔', (p) => Math.abs(p.left) < 0.32 && Math.abs(p.right) < 0.32 && p.spread > 2],
    ['오른손 번쩍', '✋', rightUp]
  ];
  return session(3, true, (pose, dt, s) => {
    const [cue, symbol, match] = shots[s.score];
    s.elapsed += dt;
    s.symbol = symbol;
    s.cue = cue + ' · ' + Math.max(1, Math.ceil((2400 - s.elapsed) / 800));
    s.meter = fraction(s.elapsed / 2400);
    if (s.elapsed >= 2400) {
      s.elapsed = 0;
      if (match(pose)) {
        s.score++;
        return '찰칵! 잘 찍혔어요.';
      }
      s.retry = true;
      return '다시 한 장! 셔터 순간까지 자세를 유지해요.';
    }
    return '카운트가 끝날 때 포즈를 맞춰요.';
  });
}

/** @returns {object} 어깨 경사가 공의 좌우 속도를 정한다. 세 홀 안에 각 450ms 머물면 성공한다. */
function golf() {
  const holes = [0.22, 0.78, 0.5];
  return session(3, false, (pose, dt, s) => {
    s.hole = holes[s.score];
    s.symbol = '⛳';
    s.cue = s.score + 1 + '번 홀';
    const slope = Math.abs(pose.tilt) < 0.065 ? 0 : Math.max(-1, Math.min(1, pose.tilt * 2));
    s.ball = fraction(s.ball + (slope * dt) / 1500);
    if (held(s, Math.abs(s.ball - s.hole) < 0.075 && slope === 0, dt, 450)) {
      s.score++;
      s.holding = false;
      return '홀인!';
    }
    return '낮춘 어깨 쪽으로 공이 굴러가요. 홀 위에서 수평으로 멈추세요.';
  });
}

/** @param {number[][]} positions 좌·우 손의 단계별 높이. @param {string[]} cues 단계 이름. @param {number[]} [spreads] 각 단계의 손과 중앙 간격(px). @returns {object} 공용 장갑 시범 데이터. */
function handDemo(positions, cues, spreads = []) {
  return {
    label: cues.join(', '),
    duration: 2600,
    cues,
    hands: ['left', 'right'].map((side, i) => ({
      side,
      frames: positions.map((pair, n) => ({
        offset: n / (positions.length - 1),
        x: 180 + (i ? 1 : -1) * (spreads[n] ?? 70),
        y: pair[i]
      }))
    }))
  };
}
const alternate = handDemo(
  [
    [145, 145],
    [70, 145],
    [145, 145],
    [145, 70],
    [145, 145]
  ],
  ['왼손', '내리기', '오른손']
);
export const partyGames = [
  {
    id: 'flag-call',
    title: '깃발 신호소',
    instruction: '다섯 번의 깃발 신호에 맞춰 손을 들어요.',
    controls: [
      '청기는 왼손, 홍기는 오른손을 들어요.',
      '들지 않는 손은 어깨 아래로 내려요.',
      '두 깃발이면 양손을 함께 들어요.'
    ],
    demo: handDemo([[145,145],[70,145],[145,70],[70,70],[145,145]],['왼손','오른손','양손']),
    create: flags
  },
  {
    id: 'crystal-mine',
    title: '교대 채굴장',
    instruction: '8초 안에 왼손과 오른손을 번갈아 광석을 여덟 번 캐요.',
    controls: [
      '양손을 아래로 내려요.',
      '표시된 손을 어깨 위로 들어요.',
      '다시 두 손을 내린 뒤 반대 손으로 캐요.'
    ],
    demo: alternate,
    create: mine
  },
  {
    id: 'quick-catch',
    title: '찌를 봐!',
    instruction: '입질에 맞춰 세 마리를 낚아요.',
    controls: [
      '두 손을 낮추고 찌를 봐요.',
      '물고기가 뜨면 0.9초 안에 한 손을 올려요.',
      '너무 일찍 당기면 다시 던져요.'
    ],
    demo: handDemo(
      [
        [145, 145],
        [145, 145],
        [65, 145],
        [145, 145]
      ],
      ['기다리기', '낚아채기']
    ),
    create: fish
  },
  {
    id: 'pose-photo',
    title: '포즈 사진관',
    instruction: '셔터가 닫힐 때 세 가지 포즈를 완성해요.',
    controls: [
      '화면에 나온 포즈를 확인해요.',
      '만세, 양팔 벌리기, 오른손 들기를 차례로 찍어요.',
      '카운트가 끝날 때까지 유지해요.'
    ],
    demo: handDemo(
      [
        [65, 65],
        [105, 105],
        [145, 65],
        [65, 65]
      ],
      ['만세', '양팔 벌리기', '오른손'],
      [65, 127, 70, 65]
    ),
    create: photo
  },
  {
    id: 'tilt-putt',
    title: '어깨 퍼팅',
    instruction: '어깨를 기울여 공을 세 홀에 차례로 넣어요.',
    controls: [
      '왼쪽 어깨를 낮추면 공이 왼쪽으로 굴러가요.',
      '반대쪽으로 기울이면 오른쪽으로 움직여요.',
      '홀 위에서 어깨를 수평으로 맞춰요.'
    ],
    demo: handDemo(
      [
        [115, 115],
        [150, 85],
        [115, 115],
        [85, 150],
        [115, 115]
      ],
      ['기울이기', '수평으로 멈추기']
    ),
    create: golf
  }
];
