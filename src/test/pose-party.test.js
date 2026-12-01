/**
 * 파티 종목 5개의 실제 세션에 일정한 간격의 합성 관절을 전달한다.
 * 정상 동작, 방향 오류, 추적 손실, 제한 시간과 재시작을 웹캠 없이 재현한다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { games } from '../public/minigames/registry.js';

/** @param {string} id 종목 ID. @returns {object} 새 세션과 0.1초 단위 자세 입력 함수. */
function fixture(id) {
  const game = games.find((game) => game.id === id).create();
  let now = 0;
  /** @param {string} pose 동작 이름. @param {number} count 반복 프레임 수. @param {number} dt 프레임 간격(ms). */
  function feed(pose, count = 1, dt = 100) {
    const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.45, visibility: 1 }));
    points[11].x = 0.6;
    points[12].x = 0.4;
    points[15].x = pose === 'spread' ? 0.78 : 0.6;
    points[16].x = pose === 'spread' ? 0.22 : 0.4;
    points[15].y = ['left', 'up'].includes(pose) ? 0.25 : pose === 'spread' ? 0.45 : 0.67;
    points[16].y = ['right', 'up'].includes(pose) ? 0.25 : pose === 'spread' ? 0.45 : 0.67;
    if (pose === 'tilt-left') points[11].y += 0.1;
    if (pose === 'tilt-right') points[12].y += 0.1;
    if (pose === 'hidden') points[16].visibility = 0.1;
    if (pose === 'hidden-shoulder') points[11].visibility = 0.1;
    for (let i = 0; i < count; i++) game.update({ points, now: (now += dt) });
  }
  return { game, feed };
}

test('깃발은 올바른 손의 연속 유지 시간만 인정하고 추적 공백 뒤 다시 센다', () => {
  const { game, feed } = fixture('flag-call');
  feed('right', 6);
  feed('left', 3);
  feed('hidden');
  feed('left', 3);
  assert.equal(game.state.score, 0);
  feed('left', 1, 700);
  feed('left', 4);
  assert.equal(game.state.score, 0);
  feed('left');
  assert.equal(game.state.score, 1);
  for (const pose of ['right', 'up', 'right', 'left']) {
    feed('down', 6);
    feed(pose, 5);
  }
  assert.ok(game.complete);
  assert.equal(fixture('flag-call').game.state.score, 0);
});

test('채굴은 양손을 낮춘 뒤 교대 입력을 받고 8초를 넘기면 처음부터 다시 캔다', () => {
  const { game, feed } = fixture('crystal-mine');
  feed('left', 15);
  assert.equal(game.state.score, 0);
  feed('down');
  feed('left', 3);
  feed('right', 3);
  assert.equal(game.state.score, 1);
  feed('down', 60);
  feed('hidden', 12);
  feed('down', 20);
  assert.equal(game.state.score, 0);
  feed('down', 8);
  for (let i = 0; i < 8; i++) {
    feed('down');
    feed(i % 2 ? 'right' : 'left');
    assert.equal(game.state.score, i + 1);
  }
  assert.ok(game.complete);
});

test('낚시는 조기 입력과 반응 시간 초과를 구분하고 입질 후에만 낚인다', () => {
  const { game, feed } = fixture('quick-catch');
  feed('down');
  feed('left');
  assert.equal(game.state.cue, '다시 도전');
  feed('down', 7);
  feed('down', 24);
  assert.equal(game.state.cue, '다시 도전');
  assert.equal(game.state.score, 0);
  for (let i = 0; i < 3; i++) {
    for (let frame = 0; frame < 40 && !game.state.cue.startsWith('지금'); frame++) feed('down');
    assert.match(game.state.cue, /^지금/);
    feed('right');
    assert.equal(game.state.score, i + 1);
  }
  assert.ok(game.complete);
});

test('촬영은 셔터 시각의 양손 높이와 간격으로 세 포즈를 구분한다', () => {
  const { game, feed } = fixture('pose-photo');
  feed('up', 24);
  feed('down');
  assert.equal(game.state.cue, '다시 도전');
  for (const [index, pose] of ['up', 'spread', 'right'].entries()) {
    feed('down', 6);
    feed(pose, 24);
    assert.equal(game.state.score, index + 1);
  }
  assert.ok(game.complete);
});

test('퍼팅은 양쪽 어깨로 좌우 조향하고 각 홀에서 수평으로 멈춰야 한다', () => {
  const { game, feed } = fixture('tilt-putt');
  feed('down');
  feed('tilt-left', 2);
  const previous = game.state.ball;
  feed('hidden-shoulder', 5);
  assert.equal(game.state.ball, previous);
  feed('tilt-right', 3);
  assert.ok(game.state.ball > previous);
  for (const [index, target] of [0.22, 0.78, 0.5].entries()) {
    feed('hidden', 7); // 퍼팅은 손목이 보이지 않아도 어깨 입력을 계속 받는다.
    for (let n = 0; n < 25 && Math.abs(target - game.state.ball) > 0.03; n++) {
      feed(target < game.state.ball ? 'tilt-left' : 'tilt-right', 1, 50);
    }
    feed('hidden', 6);
    assert.equal(game.state.score, index + 1);
  }
  assert.ok(game.complete);
});
