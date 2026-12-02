/** 미니게임 가중치의 확률·경계와 추첨 이력/상태 전이를 고정 난수로 검증한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionWeights,selectTicket,beginSelection,advanceSelection} from '../public/minigames/selection.js';
import {boardGames} from '../public/minigames/registry.js';

test('추첨 이력이 없으면 균등하고 최근/누적 출현은 확률을 낮춘다',()=>{
  const fresh=selectionWeights(boardGames);
  assert.equal(fresh.length,10);assert.ok(fresh.every(p=>p.probability===.1));
  const ids=boardGames.map(g=>g.id);
  const weighted=selectionWeights(boardGames,[ids[2],ids[1],ids[0]]);
  assert.ok(weighted[0].weight<weighted[1].weight);
  assert.ok(weighted[1].weight<weighted[2].weight);
  assert.ok(weighted[2].weight<weighted[3].weight);
  assert.ok(Math.abs(weighted.reduce((n,p)=>n+p.probability,0)-1)<1e-12);
  const recovered=selectionWeights(boardGames,[ids[0],ids[1],ids[2],ids[3]]);
  assert.ok(recovered[0].weight>weighted[0].weight,'최근 이력에서 밀려나면 확률 회복');
  const repeated=selectionWeights(boardGames,[ids[0],ids[0],ids[1],ids[2],ids[3]]);
  assert.ok(repeated[0].weight<recovered[0].weight,'누적 출현 횟수도 반영');
  assert.ok(selectionWeights(boardGames,Array(10000).fill(ids[0])).every(p=>p.weight>0),'반복 게임도 확률 0으로 제외하지 않음');
});

test('정수 추첨의 모든 구간 크기는 해당 가중치와 일치한다',()=>{
  const rows=selectionWeights(boardGames,[boardGames[0].id]);
  const counts=new Map(rows.map(p=>[p.id,0]));
  const total=rows.reduce((n,p)=>n+p.weight,0);
  for(let ticket=0;ticket<total;ticket++){
    const id=selectTicket(rows,ticket);counts.set(id,counts.get(id)+1);
  }
  rows.forEach(p=>assert.equal(counts.get(p.id),p.weight));
  for(const ticket of [-1,.5,total,NaN])assert.throws(()=>selectTicket(rows,ticket));
  assert.throws(()=>selectionWeights([]));
});

test('판이 달라도 이력은 유지하고 마감 전에는 연습을 열지 않는다',()=>{
  const room={phase:'game',round:2,roll:{serial:4},turn:1,players:[{name:'a',position:3},{name:'b',position:7}],gameHistory:[boardGames[0].id]};
  beginSelection(room,'b',boardGames,()=>0,1000);
  assert.equal(room.gameHistory.length,2);
  assert.equal(room.turn,1);assert.equal(room.players[1].position,7);
  advanceSelection(room,room.draw.readyAt-1);assert.equal(room.phase,'roulette');
  advanceSelection(room,room.draw.readyAt);assert.equal(room.phase,'practice');
  room.minigame.members[0].ready=true;
  advanceSelection(room,100000);assert.equal(room.minigame.members[0].ready,true);
});
