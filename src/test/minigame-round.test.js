/** 공통 제한 시간과 10종의 성공·실패·순위 계약. 학습 데이터 대신 합성 Pose 좌표를 사용한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {boardGames,getGameGuide} from '../public/minigames/registry.js';
import {rankMinigame} from '../public/minigames/round-rules.js';

/** @param {object} options 어깨 경사, 손 높이/간격, 손목 가림. @returns {object[]} Pose 화면 좌표. */
export function pose({tilt=0,left=-1,right=-1,spread=1,hidden=false}={}){
  const p=Array.from({length:33},()=>({x:.5,y:.5,visibility:1}));
  p[11]={x:.6,y:.4,visibility:1};p[12]={x:.4,y:.4+tilt*.2,visibility:1};
  p[15]={x:.5+spread*.1,y:.4-left*.2,visibility:hidden?0:1};
  p[16]={x:.5-spread*.1,y:p[12].y-right*.2,visibility:hidden?0:1};
  return p;
}

test('10종 안내에 실패·종료 조건이 있고 8종은 검출 손실에도 45초에 끝난다',()=>{
  assert.equal(boardGames.length,10);
  for(const game of boardGames){
    const guide=getGameGuide(game.id);
    assert.ok(guide.steps.includes(game.rules.failure));
    assert.ok(guide.steps.includes(game.rules.ending));
    if(!game.rules.limitMs)continue;
    const session=game.create();
    session.setClock({startedAt:3000,serverNow:0},0);
    session.update({points:pose({left:1}),now:2500});
    assert.equal(session.state.score,0,'카운트다운 중 입력 제외');
    session.update({points:pose(),now:3000});
    session.tick(47999);assert.equal(session.complete,false);
    session.tick(48000);assert.equal(session.complete,true);
    assert.equal(session.report.outcome,'timeout');
    assert.equal(session.report.elapsedMs,45000);
    session.update({points:pose({left:1,right:1}),now:49000});
    assert.equal(session.report.outcome,'timeout','종료 뒤 기록 고정');
  }
});

test('운석은 손목 없이 조향하며 충돌 시 초기화해도 최고 기록을 보존한다',()=>{
  const game=boardGames.find(g=>g.id==='meteor-run').create();
  for(let now=0;now<=24000&&!game.complete;now+=50){
    const target=game.state.obstacle<.5?.9:.1;
    const tilt=Math.max(-1,Math.min(1,(target-game.state.x)*10));
    game.update({points:pose({tilt,hidden:true}),now});
  }
  assert.equal(game.report.outcome,'complete');assert.equal(game.report.score,20);
  const fail=boardGames.find(g=>g.id==='meteor-run').create();
  for(let now=0;now<=7200;now+=50)fail.update({points:pose(),now});
  assert.ok(fail.state.bestScore>0);
  assert.ok(fail.state.bestScore>=fail.state.score);
});

test('탑은 손목 없이 20초 유지하면 성공하고 과도하게 기울이면 무너진다',()=>{
  const game=boardGames.find(g=>g.id==='balance-stack').create();
  for(let now=0;now<=20000;now+=50)game.update({points:pose({hidden:true}),now});
  assert.equal(game.report.score,10);assert.equal(game.report.outcome,'complete');
  const fail=boardGames.find(g=>g.id==='balance-stack').create();
  for(let now=0;now<=3000;now+=50)fail.update({points:pose({tilt:1}),now});
  assert.equal(fail.state.score,0);
});

test('두 대결의 연습에서도 무입력 타임아웃이 라운드를 끝내며 선택 후 충전을 초기화한다',()=>{
  for(const id of ['hide-seek','snow-fight']){
    const game=boardGames.find(g=>g.id===id).create();
    game.update({points:pose(),now:0});
    for(let round=1;round<=4;round++)game.tick(round*12000);
    assert.equal(game.complete,true);assert.equal(game.state.score,0);
    const active=boardGames.find(g=>g.id===id).create();
    for(let now=0;now<12000&&!active.complete;now+=50){
      active.update({points:pose({left:1,right:1}),now});
    }
    assert.equal(active.complete,true);
    assert.ok(active.state.players.some(p=>p.score>0));
  }
});

test('공동 순위·완료 속도·최고 진행도·포기 순서를 보상에 연결한다',()=>{
  const rows=rankMinigame([
    {name:'slow',result:'complete',score:5,elapsedMs:12000},
    {name:'fast',result:'complete',score:5,elapsedMs:10000},
    {name:'tie',result:'complete',score:5,elapsedMs:10000},
    {name:'partial',result:'timeout',score:3,elapsedMs:45000},
    {name:'empty',result:'timeout',score:0,elapsedMs:45000},
    {name:'skip',result:'skip',score:0,elapsedMs:0},
  ]);
  assert.deepEqual(rows.map(p=>[p.name,p.place,p.gold]),[
    ['fast',1,30],['tie',1,30],['slow',3,10],['partial',4,5],['empty',5,0],['skip',6,0],
  ]);
  assert.deepEqual(rankMinigame([{result:'complete',score:3,elapsedMs:1},{result:'complete',score:3,elapsedMs:5}],true).map(p=>p.place),[1,1]);
});

// 방 정산을 가상 서버 시각으로 검증해 45초를 실제로 기다리지 않고 마감 경계를 검사한다.
const {startMinigame,validReport,advanceMinigame}=await import('../minigame-round.js');
test('서버 마감·보고 검증·정산 재호출이 금화를 중복 지급하지 않는다',()=>{
  const room={phase:'minigame',minigame:{game:'flag-call',members:[{name:'A'},{name:'B'}]},players:[{name:'A',gold:30,walletRevision:0},{name:'B',gold:30,walletRevision:0}]};
  startMinigame(room.minigame,0);
  const report={outcome:'complete',score:5,elapsedMs:1000};
  assert.equal(validReport(room.minigame,report,1000),false,'시작 전 결과 거절');
  assert.equal(validReport(room.minigame,{...report,score:99},4000),false);
  assert.equal(validReport(room.minigame,{...report,elapsedMs:40000},4000),false);
  assert.equal(validReport(room.minigame,report,4000),true);
  Object.assign(room.minigame.members[0],{result:'complete',score:5,elapsedMs:1000});
  advanceMinigame(room,undefined,49999);assert.equal(room.phase,'minigame');
  advanceMinigame(room,undefined,50000);assert.equal(room.phase,'minigame-results');
  assert.deepEqual(room.players.map(p=>p.gold),[60,30]);
  assert.equal(room.minigame.results[1].result,'timeout');
  advanceMinigame(room,undefined,90000);
  assert.deepEqual(room.players.map(p=>p.gold),[60,30]);
});
