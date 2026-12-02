/**
 * 숨바꼭질·눈싸움의 공유 규칙. 서버는 실제 방 인원으로, 개인 연습은 봇 한 명으로 실행한다.
 * 선택은 choices에 숨겨 두며 viewContest로 공개 상태만 전달한다. version으로 재전송을 차단한다.
 */
export const contestGames = ['hide-seek', 'snow-fight'];

/** @param {string} game 종목 ID. @param {string[]} names 참가자 순서. @param {number} now 서버 시각 ms. @returns {object} 경기 상태. */
export function createContest(game, names, now) {
  return {
    game,
    version: 0,
    round: 0,
    total: names.length * 2,
    deadline: now + 12000,
    done: false,
    players: names.map((name) => ({ name, score: 0 })),
    choices: Object.create(null),
    message: '첫 라운드',
    reveal: []
  };
}

/** @param {object} match 경기. @param {string} name 로컬 계정. @returns {object} 비공개 선택을 제거한 현재 사용자용 상태. */
export function viewContest(match, name) {
  const { choices, ...visible } = match;
  return {
    ...visible,
    self: name,
    submitted: Object.hasOwn(choices, name),
    actor: match.players[match.round % match.players.length].name
  };
}

/** @param {object} match 경기. @param {number} now 서버 시각. 미응답은 무득점으로 처리하고 모든 선택이 모이면 정산한다. */
export function advanceContest(match, now) {
  if (match.done || (now < match.deadline && Object.keys(match.choices).length < match.players.length))
    return;
  const actor = match.players[match.round % match.players.length];
  const attack = match.choices[actor.name];
  match.reveal = [];
  for (const player of match.players) {
    if (player === actor) continue;
    const choice = match.choices[player.name];
    if (!attack || !choice) continue;
    const caught = attack.lane === choice.lane;
    if (match.game === 'hide-seek') {
      if (caught) actor.score += 2;
      else player.score++;
    } else {
      // 공격자와 같은 레인에 선 참가자가 맞는다. 회피자는 1점, 명중은 충전 횟수만큼 득점한다.
      if (caught) actor.score += attack.power;
      else player.score++;
    }
    match.reveal.push({ name: player.name, lane: choice.lane, hit: caught });
  }
  match.message = actor.name + '의 선택 ' + (attack ? attack.lane + 1 : '시간 초과');
  match.round++;
  match.version++;
  match.choices = Object.create(null);
  match.done = match.round >= match.total;
  match.deadline = now + 14000;
}

/**
 * @param {object} match 경기. @param {string} name 요청자. @param {object} input version,lane,power.
 * @param {number} now 서버 시각 ms. @returns {boolean} 현재 단계의 최초 유효 선택을 반영했는지 여부.
 */
export function chooseContest(match, name, input, now) {
  advanceContest(match, now);
  if (
    match.done ||
    input.version !== match.version ||
    !match.players.some((p) => p.name === name) ||
    Object.hasOwn(match.choices, name) ||
    !Number.isInteger(input.lane) ||
    input.lane < 0 ||
    input.lane >= (match.game === 'hide-seek' ? 4 : 3) ||
    !Number.isInteger(input.power) ||
    input.power < 1 ||
    input.power > 3
  )
    return false;
  match.choices[name] = { lane: input.lane, power: input.power };
  advanceContest(match, now);
  return true;
}
