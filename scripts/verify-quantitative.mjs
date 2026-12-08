/**
 * 실험 원시 CSV(gzip)를 다시 읽어 RNG·프로덕션 추첨 결과·요약 통계를 대조한다.
 * 새 실험을 만들지 않고 저장된 결과만 검증한다. 인자는 정량 실행 결과 디렉터리다.
 */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {experimentRandom} from './measure-random.mjs';
import {selectionWeights,selectTicket} from '../src/public/minigames/selection.js';
import {boardGames} from '../src/public/minigames/registry.js';
const root=process.argv[2];
const metrics=JSON.parse(await readFile(root+'/random/metrics.json','utf8'));
const csv=gunzipSync(await readFile(root+'/random/draws.csv.gz')).toString().trim().split('\n').slice(1);
assert.equal(csv.length,200000);
let active,history,rng,repeats=0;
const totals={uniform:{repeats:0,unique20:0},weighted:{repeats:0,unique20:0}};
for(const line of csv){
  const [method,series,step,seed,ticket,total,game]=line.split(',');
  const key=method+series;
  if(key!==active){active=key;history=[];rng=experimentRandom(Number(seed));repeats=0;}
  const weights=selectionWeights(boardGames,method==='weighted'?history:[]);
  assert.equal(weights.reduce((a,g)=>a+g.weight,0),Number(total));
  assert.equal(rng(Number(total)),Number(ticket));
  assert.equal(selectTicket(weights,Number(ticket)),game);
  if(history.at(-1)===game)repeats++;
  history.push(game);
  if(Number(step)===20)totals[method].unique20+=new Set(history).size;
  if(Number(step)===100)totals[method].repeats+=repeats;
}
for(const method of Object.keys(totals)){
  assert.ok(Math.abs(totals[method].repeats/99000-metrics.selection[method].repeat_rate.mean)<1e-12);
  assert.equal(totals[method].unique20/1000,metrics.selection[method].unique20.mean);
}
const dice=gunzipSync(await readFile(root+'/random/dice.csv.gz')).toString().trim().split('\n').slice(1).map(line=>Number(line.split(',')[1]));
assert.equal(dice.length,100000);assert.ok(dice.every(v=>Number.isInteger(v)&&v>=1&&v<=6));
for(const row of metrics.dice){
  const counts=Array(6).fill(0);dice.slice(0,row.n).forEach(v=>counts[v-1]++);
  assert.deepEqual(counts,row.counts);
}
for(const bound of [1,6,10000,0xffffffff]){
  const rng=experimentRandom(42);
  for(let i=0;i<1000;i++){const v=rng(bound);assert.ok(Number.isInteger(v)&&v>=0&&v<bound);}
}
assert.throws(()=>experimentRandom(0));assert.throws(()=>experimentRandom(42)(0));
console.log('원시 추첨 200,000개, 주사위 100,000개 재검증 통과');
