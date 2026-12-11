/** 봇의 난이도·기록 범위, 사람 준비 보존과 10종 경기/정산 생명주기를 가상 시계로 검증한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {simulateBotGame,tickBots,reactionTime} from '../bots.js';
import {botProfiles} from '../public/bot-profiles.js';
import {roundRules} from '../public/minigames/round-rules.js';
import {startMinigame} from '../minigame-round.js';
import {createContest,contestGames,chooseContest} from '../public/minigames/party-contest.js';
/** @returns {Function} 재현 가능한 [0,1) 난수. 서비스의 crypto 난수와 별개다. */
function rng(){let seed=42;return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
/** @returns {object} 사람 한 명과 보통 봇 한 명의 초기 방. */
function roomFixture(){return {phase:'practice',round:1,roundCount:1,turn:0,players:[{name:'human',gold:30,crowns:0,walletRevision:0},{name:'bot',bot:true,difficulty:'normal',gold:30,crowns:0,walletRevision:0}],minigame:{game:'flag-call',serial:0,members:[{name:'human',ready:false},{name:'bot',ready:false}]}};}
test('난이도 반응 범위와 8종 점수/시간 상한, 어려움의 평균 기록 우위를 확인한다',()=>{
  for(const profile of Object.values(botProfiles)){
    assert.equal(reactionTime(profile,()=>0),profile.reaction[0]);assert.equal(reactionTime(profile,()=>.99999),profile.reaction[1]);
  }
  const means={};
  for(const difficulty of Object.keys(botProfiles)){
    const random=rng();let total=0;
    for(const [game,rule] of Object.entries(roundRules).filter(([,r])=>r.goal))for(let i=0;i<200;i++){
      const result=simulateBotGame(game,difficulty,random);
      assert.ok(result.score>=0&&result.score<=rule.goal);assert.ok(result.elapsedMs>0&&result.elapsedMs<=rule.limitMs);
      if(result.result==='complete')assert.equal(result.score,rule.goal);
      else assert.equal(result.elapsedMs,rule.limitMs);
      total+=result.score/rule.goal;
    }
    means[difficulty]=total;
  }
  assert.ok(means.hard>means.normal&&means.normal>means.easy);
});
test('봇 준비 완료가 사람의 준비를 대신하지 않는다',()=>{
  const room=roomFixture();let started=false;const hooks={start:()=>{started=true;}};
  tickBots(room,0,rng(),hooks);tickBots(room,1300,rng(),hooks);
  assert.equal(room.minigame.members[1].ready,true);assert.equal(room.minigame.members[0].ready,false);assert.equal(started,false);
  room.minigame.members[0].ready=true;tickBots(room,1400,rng(),hooks);assert.equal(started,true);
});
test('10종 모두 봇이 결과를 내고 보상·확인 뒤 보드로 돌아간다',()=>{
  for(const game of Object.keys(roundRules)){
    const room=roomFixture(),random=rng();room.minigame.game=game;room.minigame.members[0].ready=true;
    let contest;
    const hooks={contest:()=>contest,start:(r,now)=>{r.phase='minigame';startMinigame(r.minigame,now);if(contestGames.includes(game))contest=createContest(game,r.players.map(p=>p.name),r.minigame.startedAt);}};
    for(let now=0;now<220000&&room.phase!=='game';now+=100){
      if(room.phase==='minigame'&&now>=room.minigame.startedAt){
        if(contest&&!contest.done)chooseContest(contest,'human',{version:contest.version,lane:0,power:1},now);
        else if(!contest)Object.assign(room.minigame.members[0],{result:'skip',score:0,elapsedMs:0});
      }
      if(room.phase==='minigame-results')room.minigame.members[0].ack=true;
      tickBots(room,now,random,hooks);
    }
    assert.equal(room.phase,'game',game);
    const member=room.minigame.members.find(p=>p.name==='bot');assert.ok(member.result&&member.result!=='skip',game);assert.equal(member.ack,true);
    const award=room.minigame.results.find(p=>p.name==='bot').gold;assert.equal(room.players[1].gold,30+award);
    const before=room.players[1].gold;tickBots(room,250000,random,{...hooks,roll:()=>{}});assert.equal(room.players[1].gold,before);
  }
});
test('보드·상점·행운·최종 교환에서 봇만 처리하고 이중 교환하지 않는다',()=>{
  const room=roomFixture();room.phase='game';let rolls=0,shops=0;
  const hooks={roll:()=>{rolls++;},continueShop:()=>{shops++;room.phase='game';}};
  tickBots(room,0,rng(),hooks);tickBots(room,3000,rng(),hooks);assert.equal(rolls,0);
  room.turn=1;tickBots(room,3100,rng(),hooks);assert.equal(rolls,1);
  room.phase='shop';room.shop={name:'bot'};tickBots(room,4000,rng(),hooks);tickBots(room,5600,rng(),hooks);assert.equal(shops,1);
  room.phase='gamble';room.gamble={name:'bot'};tickBots(room,6000,rng(),hooks);tickBots(room,7600,rng(),hooks);assert.equal(room.phase,'game');
  room.phase='finished';room.players[1].gold=250;room.players[0].settlementReady=true;
  tickBots(room,8000,rng(),hooks);tickBots(room,9600,rng(),hooks);tickBots(room,10000,rng(),hooks);
  assert.equal(room.players[1].gold,50);assert.equal(room.players[1].crowns,2);assert.equal(room.players[1].settlementReady,true);assert.equal(room.players[0].gold,30);
});
