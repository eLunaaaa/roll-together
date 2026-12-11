/** 봇 설정 검증용 고정 시드 모의 경기. 결과는 실제 사용자/모델 정확도 측정이 아니다. stdout에 JSON을 출력한다. */
import {simulateBotGame,reactionTime} from '../src/bots.js';
import {botProfiles} from '../src/public/bot-profiles.js';
import {roundRules} from '../src/public/minigames/round-rules.js';
let seed=20261211;
/** @returns {number} 재현 가능한 [0,1) LCG 난수. 서비스 난수에는 영향이 없다. */
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
const rows=[];
for(const [difficulty,profile] of Object.entries(botProfiles)){
 const reactions=Array.from({length:10000},()=>reactionTime(profile,random));
 for(const [game,rule] of Object.entries(roundRules).filter(([,r])=>r.goal)){
  const records=Array.from({length:1000},()=>simulateBotGame(game,difficulty,random));
  const complete=records.filter(r=>r.result==='complete');
  rows.push({difficulty,game,accuracySetting:profile.accuracy,reactionMeanMs:reactions.reduce((s,n)=>s+n,0)/reactions.length,trials:records.length,completionRate:complete.length/records.length,meanScore:records.reduce((s,r)=>s+r.score,0)/records.length,goal:rule.goal,completeMeanMs:complete.length?complete.reduce((s,r)=>s+r.elapsedMs,0)/complete.length:null});
 }
}
console.log(JSON.stringify({seed:20261211,kind:'simulated bot records, not webcam recognition',rows},null,2));
