/**
 * 양손 들기 판정의 1초 유지, 관절 미검출과 재시작을 합성 프레임으로 검증한다. 카메라와 WebGL 없이 실행된다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { handRaise } from '../public/minigames/hand-raise.js';

test('양손을 연속으로 1초 유지하고 다시 연습하면 기록을 초기화한다', () => {
  const points = Array.from({length:33},() => ({y:.5,visibility:1}));
  points[15].y = points[16].y = .2;
  const practice = handRaise.create();
  const sample = now => practice.update({points,now});
  sample(0);
  assert.notEqual(sample(999),'연습 성공!');
  practice.update({now:1000});
  sample(1050);
  points[15].visibility = .1;
  sample(1800);
  points[15].visibility = 1;
  sample(1850);
  assert.notEqual(sample(2849),'연습 성공!');
  assert.equal(sample(2850),'연습 성공!');
  assert.notEqual(handRaise.create().update({points,now:3000}),'연습 성공!');
});
