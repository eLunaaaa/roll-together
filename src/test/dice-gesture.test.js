/**
 * 아래에서 위로 던져 올리는 양손 동작과 교체 가능한 입력 세션을 검증한다.
 * 한 손·미검출·상단 시작과 중복 완료가 주사위를 잘못 실행하지 않는지 확인한다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DiceGesture } from '../public/dice-gesture.js';
import { createDiceInputSession } from '../public/dice-input-session.js';

/** 주어진 손목 높이를 가진 관절 프레임을 만든다. y는 아래로 증가한다. */
function frame(left=.75,right=left,now=0) {
  const points=Array.from({length:33},()=>({x:.5,y:.4,visibility:1}));
  points[11].x=.4;
  points[12].x=.6;
  points[15].y=left;
  points[16].y=right;
  return {points,now};
}
test('one upward throw completes after a low ready pose',()=>{
  const detector=new DiceGesture();
  const states=[.75,.55,.4].map((height,index)=>detector.update(frame(height,height,index*100)));
  assert.deepEqual(states.map(state=>state.phase),['ready','rising','complete']);
  assert.equal(states.at(-1).complete,true);
  assert.equal(detector.update(frame(.4,.4,400)).complete,true);
});
test('one arm, high starting pose and tracking loss do not trigger a throw',()=>{
  const detector=new DiceGesture();
  assert.equal(detector.update(frame(.35)).complete,false);
  detector.reset();
  for (const [index,height] of [.75,.55,.35].entries())
    assert.equal(detector.update(frame(height,.75,index*100)).complete,false);
  detector.reset();
  detector.update(frame(.75,.75,0));
  detector.update(frame(.55,.55,100));
  assert.equal(detector.update({now:200}).tracked,false);
  assert.equal(detector.update(frame(.35,.35,300)).complete,false);
  detector.reset();
  detector.update(frame(.75,.75,0));
  assert.equal(detector.update(frame(.35,.35,1000)).complete,false);
});
test('an injected recognizer shares one-shot completion, reset and disposal',()=>{
  let resets=0,disposals=0,updates=0,completed=0;
  const results=[];
  const recognizer={
    update() { updates++; return {complete:true,tracked:true,height:.2,progress:1,phase:'complete'}; },
    reset() { resets++; },
    dispose() { disposals++; },
  };
  const session=createDiceInputSession({recognizer,onResult:result=>results.push(result),onComplete:()=>completed++});
  session.update(frame());
  session.update(frame());
  session.confirm();
  assert.equal(completed,1);
  assert.equal(updates,1);
  assert.equal(results.length,1);
  session.reset();
  session.confirm();
  assert.equal(completed,2);
  assert.equal(resets,1);
  session.dispose();
  session.update(frame());
  session.confirm();
  assert.equal(completed,2);
  assert.equal(disposals,1);
});
