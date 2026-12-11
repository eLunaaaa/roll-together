/**
 * 서버 전용 봇. 공개 난이도로 모의 행동/반응 시간을 만들고 보드·연습·경기·정산을 진행한다.
 * 웹캠/학습 모델을 사용하지 않고 인간의 비공개 선택이나 미래 주사위를 읽지 않는다.
 * 계획과 타이머는 WeakMap에 보관해 참가자 API에 미래 점수가 노출되지 않게 한다.
 */
import {botProfiles} from './public/bot-profiles.js';
import {roundRules} from './public/minigames/round-rules.js';
import {advanceMinigame} from './minigame-round.js';
import {viewContest,chooseContest} from './public/minigames/party-contest.js';
import {rankCrowns,crownPrice} from './public/economy.js';
import {rollDuration} from './public/series.js';
const states=new WeakMap(),plans=new WeakMap();
/** @param {object} profile 난이도 설정. @param {Function} random [0,1) 난수. @returns {number} 반응 지연 ms. */
export function reactionTime(profile,random){return Math.round(profile.reaction[0]+random()*(profile.reaction[1]-profile.reaction[0]));}
/**
 * 기록형 8종의 모의 행동을 45초까지 진행해 최고 기록·완료 시간을 만든다.
 * 성공률은 행동 단위다. 연속 기록 종목은 실수 시 초기화하므로 최종 완주율과 다르다.
 * @param {string} game 종목 ID. @param {string} difficulty 난이도 ID. @param {Function} random [0,1) 난수.
 * @returns {{result:string,score:number,elapsedMs:number}} 서버 랭킹용 완료/시간초과 기록.
 */
export function simulateBotGame(game,difficulty,random){
  const rule=roundRules[game],profile=botProfiles[difficulty];
  const minimum={'flag-call':700,'crystal-mine':550,'quick-catch':2200,'pose-photo':2400,'tilt-putt':2200,'meteor-run':1000,'rhythm-chop':700,'balance-stack':2000}[game];
  if(!rule?.goal||minimum===undefined||!profile)throw new Error('지원하지 않는 봇 경기');
  let elapsed=0,score=0,best=0,miningStart=0;
  while(elapsed<rule.limitMs){
    const reaction=reactionTime(profile,random);
    elapsed+=minimum+reaction;
    if(elapsed>rule.limitMs)break;
    if(game==='crystal-mine'&&elapsed-miningStart>8000){score=0;miningStart=elapsed;}
    const success=random()<profile.accuracy&&(game!=='quick-catch'||reaction<=900);
    if(success)score++;
    else if(['crystal-mine','meteor-run','balance-stack'].includes(game)){score=0;if(game==='crystal-mine')miningStart=elapsed;}
    best=Math.max(best,score);
    if(best>=rule.goal)return {result:'complete',score:rule.goal,elapsedMs:elapsed};
  }
  return {result:'timeout',score:best,elapsedMs:rule.limitMs};
}
/**
 * 한 번의 서버 tick에서 봇만 갱신한다. 인간의 준비/결과/주사위는 대신 입력하지 않는다.
 * @param {object} room 방. @param {number} now 서버 Unix ms. @param {Function} random [0,1) 난수.
 * @param {object} hooks roll(room,player),continueShop(room,player),start(room,now),contest(room).
 * @returns {void} 방 상태와 봇의 지갑·준비·결과를 갱신한다.
 */
export function tickBots(room,now,random,hooks){
  const bots=room.players.filter(p=>p.bot);if(!bots.length||room.phase==='lobby')return;
  const key=[room.round,room.phase,room.roll?.serial??0,room.minigame?.serial??0].join(':');
  let state=states.get(room);
  if(state?.key!==key){state={key,since:now};states.set(room,state);}
  const waiting=now-state.since;
  if(room.phase==='practice'&&waiting>=1200){
    room.minigame.members.forEach(member=>{if(bots.some(p=>p.name===member.name))member.ready=true;});
    if(room.minigame.members.every(p=>p.ready))hooks.start(room,now);
  }else if(room.phase==='game'){
    const actor=room.players[room.turn];
    if(actor.bot&&waiting>=1800+(room.roll?rollDuration(room.roll):0))hooks.roll(room,actor);
  }else if(room.phase==='shop'&&waiting>=1500){
    const actor=bots.find(p=>p.name===room.shop.name);if(actor)hooks.continueShop(room,actor);
  }else if(room.phase==='gamble'&&waiting>=1500){
    if(bots.some(p=>p.name===room.gamble.name)){delete room.gamble;room.phase='game';}
  }else if(room.phase==='minigame'&&now>=room.minigame.startedAt){
    const mini=room.minigame,contest=hooks.contest(room);
    let data=plans.get(mini);if(!data){data=new Map();plans.set(mini,data);}
    for(const bot of bots){
      const member=mini.members.find(p=>p.name===bot.name);if(member.result)continue;
      if(contest){
        const visible=viewContest(contest,bot.name);if(visible.done||visible.submitted)continue;
        const tag=bot.name+':'+visible.version;
        if(!data.has(tag)){
          const profile=botProfiles[bot.difficulty];
          data.set(tag,{due:now+reactionTime(profile,random)+(mini.game==='snow-fight'?(bot.difficulty==='hard'?1800:bot.difficulty==='normal'?1200:600):0),act:random()<profile.accuracy,lane:Math.floor(random()*(mini.game==='hide-seek'?4:3)),power:bot.difficulty==='hard'?3:bot.difficulty==='normal'?2:1});
        }
        const choice=data.get(tag);
        if(choice.act&&now>=choice.due)chooseContest(contest,bot.name,{version:visible.version,lane:choice.lane,power:choice.power},now);
      }else{
        if(!data.has(bot.name))data.set(bot.name,simulateBotGame(mini.game,bot.difficulty,random));
        const result=data.get(bot.name);
        if(now>=mini.startedAt+result.elapsedMs)Object.assign(member,result);
      }
    }
    advanceMinigame(room,contest,now);
  }else if(room.phase==='minigame-results'&&waiting>=1500){
    room.minigame.members.forEach(member=>{if(bots.some(p=>p.name===member.name))member.ack=true;});
    if(room.minigame.members.every(p=>p.ack))room.phase='game';
  }else if(room.phase==='finished'&&waiting>=1500){
    for(const bot of bots)if(!bot.settlementReady){
      const count=Math.floor(bot.gold/crownPrice);bot.gold-=count*crownPrice;bot.crowns+=count;
      bot.walletRevision++;bot.settlementReady=true;
    }
    rankCrowns(room);
    if(room.round===room.roundCount&&room.players.every(p=>p.settlementReady))room.seriesWinners=room.standings.filter(p=>p.place===1).map(p=>p.name);
  }
}
