/**
 * 카메라 좌표로 두 번 흔들기 판정을 검증한다.
 * 한 손 움직임·미검출·긴 프레임 공백이 주사위 입력으로 잘못 이어지지 않는지 확인한다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DiceGesture } from '../public/dice-gesture.js';

/** 주어진 손목 높이를 가진 가시 관절 프레임을 만든다. y는 아래로 증가한다. */
function points(left=.75,right=left) {
  const result=Array.from({length:33},()=>({x:.5,y:.4,visibility:1}));
  result[11].x=.4;
  result[12].x=.6;
  result[15].y=left;
  result[16].y=right;
  return result;
}
test('two complete bilateral cycles trigger a roll',()=>{
  const detector=new DiceGesture();
  const states=[.75,.55,.75,.55,.75].map((height,index)=>detector.update(points(height),index*100));
  assert.deepEqual(states.map(state=>state.count),[0,0,1,1,2]);
  assert.equal(states.at(-1).complete,true);
});
test('one arm, missing joints and a delayed frame do not complete the gesture',()=>{
  const detector=new DiceGesture();
  for (const [index,height] of [.75,.55,.75,.55,.75].entries())
    assert.equal(detector.update(points(height,.75),index*100).complete,false);
  detector.reset();
  detector.update(points(.75),0);
  detector.update(points(.55),100);
  assert.equal(detector.update(undefined,200).tracked,false);
  assert.equal(detector.update(points(.75),300).count,0);
  detector.update(points(.55),400);
  assert.equal(detector.update(points(.75),1100).count,0);
});
