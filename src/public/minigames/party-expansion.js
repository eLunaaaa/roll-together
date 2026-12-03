/**
 * 두 번째 파티 종목 다섯 개의 입력 세션. Pose 어깨·손목 좌표로 조향·타이밍·선택을 처리한다.
 * 대결 종목은 서버 상태를 receive로 받고, 연습에서는 같은 규칙의 봇을 사용한다.
 */
import { createContest, chooseContest, viewContest, advanceContest } from './party-contest.js';

/** @param {number} n 값. @param {number} a 하한. @param {number} b 상한. @returns {number} 제한한 값. */
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

/** @param {object[]} points 정규화 관절점. @param {boolean} wrists 손목 검출 필요 여부. @returns {object|null} 어깨 폭 기준 높이·간격·기울기. */
function poseOf(points, wrists=true) {
  if (
    !(wrists?[11,12,15,16]:[11,12]).every(
      (i) => points?.[i]?.visibility >= 0.55 && Number.isFinite(points[i].x) && Number.isFinite(points[i].y)
    )
  )
    return null;
  const [l, r, a, b] = [11, 12, 15, 16].map((i) => points[i]);
  const width = Math.abs(l.x - r.x);
  if (width < 0.045) return null;
  if(!wrists)return {tilt:(r.y-l.y)/width};
  return {
    tilt: (r.y - l.y) / width,
    left: (l.y - a.y) / width,
    right: (r.y - b.y) / width,
    spread: Math.abs(a.x - b.x) / width
  };
}

/** @param {string} id 종목. @returns {object} update·receive·configure와 상태를 갖는 독립 세션. */
function create(id) {
  const state = {
    cue: '양쪽 팔을 보여 주세요',
    symbol: '◆',
    score: 0,
    goal: id === 'meteor-run' ? 20 : 10,
    meter: 0,
    signal: '',
    x: 0.5,
    obstacle: 0.5,
    phase: 0,
    balance: 0,
    lane: 0,
    power: 1,
    players: [],
    elapsed: 0
  };
  let last,
    armed = false,
    beat = -1,
    holding = 0,
    finished = false,
    live = false,
    send,
    match,
    local,
    issued = -1,
    clockStart;
  const targets = [0.18, 0.72, 0.42, 0.86, 0.28, 0.6, 0.12, 0.52, 0.82, 0.35];
  const competitive = ['hide-seek', 'snow-fight'].includes(id);
  if (competitive) local = createContest(id, ['나', '연습 봇'], 0);

  /** 현재 단계에서 선택을 한 번만 전송한다. 연습 봇은 단계 번호로 선택해 같은 규칙을 재현한다. */
  function submit() {
    if (issued === match.version || match.submitted) return;
    issued = match.version;
    const input = { version: match.version, lane: state.lane, power: state.power };
    if (live) send(input);
    else {
      chooseContest(local, '나', input, localTime());
      chooseContest(
        local,
        '연습 봇',
        { version: input.version, lane: (input.version * 3 + 1) % (id === 'hide-seek' ? 4 : 3), power: 2 },
        localTime()
      );
      // 다음 tick이 새 버전을 receive해 유지 시간과 충전을 초기화한다.
    }
  }

  /** @returns {number} 연습 대결의 벽시계 경과 ms. 추적 손실과 무관하다. */
  function localTime(){return state.contestTime??0;}

  return {
    state,
    /** @param {number} now 단조 시각 ms. 연습 대결의 마감은 손이 가려져도 진행한다. */
    tick(now){
      if(!competitive || live || clockStart===undefined)return;
      state.contestTime=Math.max(0,now-clockStart);
      advanceContest(local,localTime());
      this.receive(viewContest(local,'나'));
    },
    /** @returns {boolean} 목표 달성 또는 서버 경기 종료 여부. */
    get complete() {
      return finished;
    },
    /** @param {object} options live는 서버 대결, send는 선택 요청 콜백이다. */
    configure(options) {
      live = options.live;
      send = options.send;
    },
    /** @param {object} snapshot 비공개 선택이 제거된 서버 경기. */
    receive(snapshot) {
      if (!snapshot) return;
      if (match?.version !== snapshot.version) {
        holding = 0;
        armed = false;
        state.power = 1;
      }
      match = snapshot;
      issued = snapshot.submitted ? snapshot.version : issued;
      finished = snapshot.done;
      state.players = snapshot.players;
      state.score = snapshot.players.find((p) => p.name === snapshot.self)?.score ?? 0;
      state.goal = snapshot.total;
      state.submitted=snapshot.submitted;
      state.round=snapshot.round;
      state.reveal=snapshot.reveal;
      const revealed=snapshot.reveal?.find(p=>p.name===snapshot.self);
      state.lastMessage=snapshot.message+(revealed?' · '+(revealed.hit?(id==='hide-seek'?'들켰어요':'맞았어요'):'피했어요'):'');
      state.deadline=snapshot.deadline;
      state.actor=snapshot.actor;
      state.cue = snapshot.done
        ? '경기 종료'
        : snapshot.submitted
          ? '다른 참가자 선택을 기다려요'
          : snapshot.message;
    },
    /** 요청 실패 시 같은 단계의 선택을 다시 시도할 수 있게 한다. */
    retry() {
      issued = -1,
    clockStart;
      holding = 0;
    },
    /** @param {object} frame points와 now(ms). @returns {string} 플레이 안내. */
    update({ points, now }) {
      if (finished) return competitive ? '경기 종료 · 점수를 확인하세요.' : '도전 성공!';
      if(clockStart===undefined && Number.isFinite(now))clockStart=now;
      this.tick(now);
      if(finished)return '경기 종료';
      const wrists=!['meteor-run','balance-stack'].includes(id);
      const pose = poseOf(points,wrists);
      const gap = now - last;
      last = now;
      if (!pose || !Number.isFinite(now) || gap > 500 || gap < 0) {
        last = undefined;
        armed = false;
        holding = 0;
        return wrists?'양쪽 어깨와 손목을 화면 안에 보여 주세요.':'양쪽 어깨를 화면 안에 보여 주세요.';
      }
      const dt = Number.isFinite(gap) ? gap : 0;
      state.elapsed += dt;
      if (competitive) {
        if (!live) this.receive(viewContest(local, '나'));
        if (!match) return '참가자 연결 중…';
        if (match.done) {
          finished = true;
          state.players = match.players;
          state.score = match.players.find((p) => p.name === match.self)?.score ?? 0;
          state.cue = '경기 종료';
          return '경기 종료';
        }
        state.players = match.players;
        state.score = match.players.find((p) => p.name === match.self)?.score ?? 0;
        state.goal = match.total;
        const actor = match.actor === match.self;
        state.cue = match.round + 1 + ' / ' + match.total + '라운드 · ' + (actor ? '내 공격' : '피하기');
        if (match.submitted) return '선택 완료 · 친구들이 고르고 있어요.';
        if (id === 'hide-seek') {
          const next = (pose.left > 0.25 ? 0 : 2) + (pose.right > 0.25 ? 1 : 0);
          holding = next === state.lane ? holding + dt : 0;
          state.lane = next;
          state.meter = holding / 1000;
          if (holding >= 1000) submit();
          return (actor ? '찾을 곳' : '숨을 곳') + ' · 왼손 1 / 양손 2 / 양손 내리기 3 / 오른손 4 · 1초 유지';
        }
        state.lane = pose.tilt < -0.16 ? 0 : pose.tilt > 0.16 ? 2 : 1;
        if (pose.spread > 1.8) armed = true;
        if (armed && pose.spread < 0.9) {
          state.power = Math.min(3, state.power + 1);
          armed = false;
        }
        // 손을 앞으로 미는 깊이는 노트북에서 불안정하다. 양손 들어 던지기로 발사한다.
        holding = Math.min(pose.left, pose.right) > 0.3 ? holding + dt : 0;
        state.meter = holding / 450;
        if (holding >= 450) submit();
        return actor
          ? '몸으로 조준 · 양손 벌렸다 모아 충전 · 양손 들어 던지기'
          : '몸으로 피할 곳 선택 · 양손 들어 확정';
      }
      if (id === 'meteor-run') {
        state.x = clamp(state.x + (pose.tilt * dt) / 900, 0.06, 0.94);
        const wave = Math.floor(state.elapsed / 1200);
        const previous = Math.floor((state.elapsed - dt) / 1200);
        state.obstacle = targets[wave % targets.length];
        state.phase = (state.elapsed % 1200) / 1200;
        if (wave > previous) {
          if (Math.abs(state.x - targets[previous % targets.length]) < 0.18) {
            state.cue = '충돌! 다시 출발';
            state.elapsed = 0;
            state.score = 0;
          } else state.score++;
        } else state.cue = '운석을 피해 앞으로!';
        state.meter = state.score / 20;
        finished = state.score >= 20;
      } else if (id === 'rhythm-chop') {
        const current = Math.floor(state.elapsed / 1000);
        state.phase = (state.elapsed % 1000) / 1000;
        state.cue = '표시선에 오면 내려치기';
        if (pose.right > 0.3) armed = true;
        if (armed && pose.right < -0.2) {
          armed = false;
          if (current !== beat && Math.abs(state.phase - 0.65) < 0.18) {
            state.score++;
            beat = current;
            state.cue = '정확해!';
          } else state.cue = '박자를 보고 다시!';
        }
        state.meter = state.phase;
        finished = state.score >= 10;
      } else {
        state.phase = (state.elapsed % 2000) / 2000;
        state.balance += ((Math.sin(state.elapsed / 750) * 0.17 + pose.tilt * 0.9) * dt) / 1000;
        state.balance = clamp(state.balance, -1.1, 1.1);
        state.cue = '기울여서 쟁반을 수평으로!';
        if (Math.abs(state.balance) > 1) {
          state.elapsed = 0;
          state.balance = 0;
          state.score = 0;
          state.cue = '와르르! 다시 쌓아요.';
        }
        state.score = Math.floor(state.elapsed / 2000);
        state.meter = 1 - Math.abs(state.balance);
        finished = state.score >= 10;
      }
      if (finished) state.cue = '도전 성공!';
      return state.cue;
    }
  };
}

const descriptions = [
  [
    'meteor-run',
    '우주 운석 피하기',
    '몸을 기울여 운석 스무 개를 피하세요.',
    ['왼쪽 어깨를 낮추면 왼쪽으로 이동해요.', '운석이 내려오는 길에서 벗어나세요.']
  ],
  [
    'rhythm-chop',
    '리듬 도마',
    '재료가 표시선에 도착할 때 열 번 썰어요.',
    ['오른손을 어깨 위로 준비해요.', '재료가 선에 닿을 때 손을 아래로 내리쳐요.']
  ],
  [
    'balance-stack',
    '흔들흔들 탑 쌓기',
    '쟁반 위에 열 개를 쌓을 때까지 버텨요.',
    ['쟁반이 기울면 반대쪽으로 몸을 기울여요.', '가운데를 유지하면 2초마다 하나씩 쌓여요.']
  ],
  [
    'hide-seek',
    '어디 숨었게?',
    '술래를 두 번씩 맡으며 찾고 숨어요.',
    [
      '왼손·양손·양손 내리기·오른손으로 장소 1~4를 골라요.',
      '1초 유지하면 선택이 확정돼요.',
      '술래는 찾은 사람당 2점, 숨은 사람은 생존 시 1점이에요.'
    ]
  ],
  [
    'snow-fight',
    '눈덩이 한 방!',
    '공격자를 돌아가며 맡아 눈덩이를 던져요.',
    [
      '몸을 기울여 왼쪽·가운데·오른쪽을 골라요.',
      '공격자는 양손을 벌렸다 모아 최대 3단계로 충전해요.',
      '양손을 어깨 위로 0.45초 들어 발사하거나 피할 곳을 확정해요.'
    ]
  ]
];
export const expansionGames = descriptions.map(([id, title, instruction, controls]) => ({
  id,
  title,
  instruction,
  controls,
  demo: {
    label: controls[0],
    duration: 3000,
    cues: [title],
    hands: ['left', 'right'].map((side, i) => ({
      side,
      frames: (id === 'rhythm-chop'
        ? [
            [145, 60],
            [145, 60],
            [145, 150],
            [145, 150]
          ]
        : id === 'snow-fight'
          ? [
              [145, 145],
              [145, 145],
              [65, 65],
              [145, 145]
            ]
          : id === 'hide-seek'
            ? [
                [60, 145],
                [60, 60],
                [145, 145],
                [145, 60]
              ]
            : [
                [140, 80],
                [110, 110],
                [80, 140],
                [110, 110]
              ]
      ).map((pair, n) => ({
        offset: n / 3,
        x: 180 + (i ? 1 : -1) * (id === 'snow-fight' && n === 0 ? 120 : 65),
        y: pair[i]
      }))
    }))
  },
  create: () => create(id)
}));
