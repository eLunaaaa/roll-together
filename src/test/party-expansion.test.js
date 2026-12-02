/** 신규 대결의 비공개 선택, 재전송·타임아웃, 실제 점수와 로컬 동작 완료를 검증한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createContest,
  viewContest,
  chooseContest,
  advanceContest
} from '../public/minigames/party-contest.js';
import { expansionGames } from '../public/minigames/party-expansion.js';

test('숨기기 선택은 자신에게도 원본이 노출되지 않고 최초 선택만 정산된다', () => {
  const match = createContest('hide-seek', ['A', 'B'], 0);
  assert.ok(chooseContest(match, 'B', { version: 0, lane: 2, power: 1 }, 1));
  assert.equal(viewContest(match, 'A').submitted, false);
  assert.equal(viewContest(match, 'B').choices, undefined);
  assert.equal(chooseContest(match, 'B', { version: 0, lane: 1, power: 1 }, 2), false);
  assert.ok(chooseContest(match, 'A', { version: 0, lane: 2, power: 1 }, 3));
  assert.equal(match.players[0].score, 2);
  assert.equal(match.version, 1);
  assert.equal(chooseContest(match, 'A', { version: 0, lane: 2, power: 1 }, 4), false);
  for (let now = 20000; !match.done; now += 20000) advanceContest(match, now);
  assert.equal(match.round, 4);
});
test('눈싸움은 충전 상한과 레인을 검증하고 명중·회피 점수를 계산한다', () => {
  const match = createContest('snow-fight', ['A', 'B', 'C'], 0);
  assert.equal(chooseContest(match, 'A', { version: 0, lane: 3, power: 1 }, 0), false);
  assert.equal(chooseContest(match, 'A', { version: 0, lane: 1, power: 4 }, 0), false);
  for (const [name, lane, power] of [
    ['A', 1, 3],
    ['B', 1, 1],
    ['C', 2, 1]
  ])
    assert.ok(chooseContest(match, name, { version: 0, lane, power }, 0));
  assert.deepEqual(
    match.players.map((p) => p.score),
    [3, 0, 1]
  );
});
/** @returns {object[]} 카메라와 같은 어깨·손목 배치. */
function points() {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  p[11] = { x: 0.6, y: 0.4, visibility: 1 };
  p[12] = { x: 0.4, y: 0.4, visibility: 1 };
  p[15] = { x: 0.65, y: 0.7, visibility: 1 };
  p[16] = { x: 0.35, y: 0.7, visibility: 1 };
  return p;
}
test('리듬은 내려치기 한 번을 한 박자에 한 번만 인정한다', () => {
  const game = expansionGames.find((g) => g.id === 'rhythm-chop').create(),
    p = points();
  for (let t = 0; t < 10000; t += 50) {
    p[16].y = t % 1000 < 600 ? 0.2 : 0.7;
    game.update({ points: p, now: t });
  }
  assert.equal(game.state.score, 10);
  assert.ok(game.complete);
});
test('추적 손실은 신규 종목의 시계를 전진시키지 않는다', () => {
  for (const definition of expansionGames) {
    const game = definition.create();
    game.update({ points: points(), now: 0 });
    game.update({ now: 100 });
    game.update({ points: points(), now: 1000 });
    assert.equal(game.state.elapsed, 0);
  }
});
