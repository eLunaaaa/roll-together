/**
 * 인원별 코스의 완주 턴·상점·미니게임 횟수를 1만 회 시뮬레이션한다.
 * --gambling을 붙이면 행운 칸 선택·연출·확인 8초 가정을 추가한다.
 * 시간은 사람이 쓴 시간이 아니라 명시한 단계별 시간 가정으로 계산한다. 원시 요약을 JSON으로 보존한다.
 * 실행: node scripts/measure-board-pace.mjs > results/board-pace/estimate.json
 */
import {courseFor} from '../src/public/arenas.js';
let state=20261210;
/** 고정 시드 xorshift32 난수. 반환은 [0,1)이며 시간 산정 전용으로 서버 난수를 바꾸지 않는다. */
function random(){state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;}
const withGambling=process.argv.includes('--gambling');
const assumptions={turnSeconds:8,minigameSeconds:65,shopSeconds:8,introAndSettlementSeconds:75,items:false,practiceIncluded:true,...(withGambling?{gambleSeconds:8}:{})};
const rows=[];
for(let count=2;count<=8;count++){
  const course=courseFor({players:Array(count)}),trials=[];
  for(let trial=0;trial<10000;trial++){
    const positions=Array(count).fill(0);let turns=0,minigames=0,shops=0,gambling=0,turn=0,finished=0;
    while(finished<count-1){
      if(positions[turn]<course.finish){
        const from=positions[turn],to=Math.min(course.finish,from+1+Math.floor(random()*6));
        positions[turn]=to;turns++;
        shops+=course.shops.filter(p=>p>from&&p<=to).length;
        if(to===course.finish)finished++;
        if(finished<count-1&&course.gambling.includes(to))gambling++;
        if(finished<count-1&&course.minigames.includes(to))minigames++;
      }
      turn=(turn+1)%count;
    }
    trials.push({turns,minigames,shops,gambling,minutes:(turns*8+minigames*65+shops*8+75+(withGambling?gambling*8:0))/60});
  }
  const sorted=trials.map(t=>t.minutes).sort((a,b)=>a-b);
  /** @param {string} key 측정 열 이름. @returns {number} 1만 회 평균. */
  const mean=key=>trials.reduce((sum,t)=>sum+t[key],0)/trials.length;
  rows.push({players:count,finish:course.finish,turns:mean('turns'),minigames:mean('minigames'),shops:mean('shops'),...(withGambling?{gambling:mean('gambling')}:{}),meanMinutes:mean('minutes'),p10:sorted[1000],p90:sorted[9000]});
}
console.log(JSON.stringify({seed:20261210,trialsPerCount:10000,assumptions,rows},null,2));
