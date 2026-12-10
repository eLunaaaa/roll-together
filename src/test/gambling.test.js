/** 행운 칸의 정확한 기대값, 베팅 한도와 중복 정산 방지를 서버 공용 함수로 검증한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {drawGamble,handleGamble,gambleChoices,maxBet} from '../public/gambling.js';
import {courseFor} from '../public/arenas.js';

test('모든 베팅액·선택에서 표본 전수 검사: 당첨 50%, 순이익 기대값 0',()=>{
  for(const [mode,choices] of Object.entries(gambleChoices))for(const choice of choices)for(let stake=1;stake<=maxBet;stake++){
    const outcomes=mode==='dice'?[1,2,3,4,5,6]:[0,1,2,3,4,5,6,7];
    const results=outcomes.map(outcome=>drawGamble(mode,choice,stake,()=>outcome));
    assert.equal(results.filter(r=>r.win).length,outcomes.length/2);
    assert.equal(results.reduce((sum,r)=>sum+r.net,0),0);
    assert.ok(results.every(r=>r.payout===0||r.payout===stake*2));
  }
});
/** @returns {object} 금화 30개의 두 참가자와 다음 턴이 이미 보존된 행운 단계 방. */
function fixture(){return {phase:'gamble',round:1,turn:1,gamble:{name:'A',serial:4},players:[{name:'A',gold:30,walletRevision:0},{name:'B',gold:30,walletRevision:0}]};}
const input={round:1,serial:4,mode:'roulette',choice:'gold',stake:30};
test('당첨·실패 정산은 한 번만, 확인 후 다음 턴을 유지한다',()=>{
  for(const [outcome,expected] of [[0,60],[1,0]]){
    const room=fixture();handleGamble(room,'A','gamblebet',input,()=>outcome,100);
    assert.equal(room.players[0].gold,expected);assert.equal(room.players[0].walletRevision,1);
    assert.throws(()=>handleGamble(room,'A','gamblebet',input,()=>outcome,100));
    assert.equal(room.players[0].gold,expected);
    handleGamble(room,'A','gamblecontinue',input,()=>outcome,100);
    assert.equal(room.phase,'game');assert.equal(room.turn,1);
    assert.throws(()=>handleGamble(room,'A','gamblecontinue',input,()=>outcome,100));
  }
});
test('잔액·정수·한도·참가자·판·일련번호·종목·선택을 검증하고 거절 시 변경하지 않는다',()=>{
  for(const patch of [{stake:31},{stake:0},{stake:-1},{stake:1.5},{stake:'10'},{stake:NaN},{round:2},{serial:3},{mode:'unknown'},{mode:'__proto__'},{choice:'high'}]){
    const room=fixture(),before=structuredClone(room);
    assert.throws(()=>handleGamble(room,'A','gamblebet',{...input,...patch},()=>0,100));assert.deepEqual(room,before);
  }
  const room=fixture();room.players[0].gold=5;
  assert.throws(()=>handleGamble(room,'A','gamblebet',input,()=>0,100));
  assert.throws(()=>handleGamble(room,'B','gamblebet',{...input,stake:1},()=>0,100));
  room.players[0].gold=0;
  handleGamble(room,'A','gamblecontinue',input,()=>0,100);assert.equal(room.phase,'game');
});
test('모든 인원에서 행운 칸은 결승·상점·미니게임과 겹치지 않는다',()=>{
  for(let n=2;n<=8;n++){
    const c=courseFor({players:Array(n)});assert.ok(c.gambling.length);
    assert.ok(c.gambling.every(i=>i>0&&i<c.finish&&!c.shops.includes(i)&&!c.minigames.includes(i)));
  }
});
