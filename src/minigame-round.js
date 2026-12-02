/** 서버 미니게임 정산. 방 조회/요청에서 마감을 확인하고 순위·금화를 한 번만 확정한다. 원본 영상은 받지 않는다. */
import {roundRules,rankMinigame,readyCountdownMs,resultGraceMs} from './public/minigames/round-rules.js';
import {advanceContest} from './public/minigames/party-contest.js';

/** @param {object} mini 전원 준비된 경기. @param {number} now Unix ms. 시작/마감과 미확인 상태를 설정한다. */
export function startMinigame(mini,now){
  mini.startedAt=now+readyCountdownMs;
  mini.deadline=mini.startedAt+(roundRules[mini.game].limitMs??mini.members.length*2*12000);
  mini.members.forEach(p=>{p.ack=false;});
}

/**
 * @param {object} mini 경기. @param {object} input outcome,score,elapsedMs. @param {number} now Unix ms.
 * @returns {boolean} 현재 경기에서 제출 가능한 기록인지. 좌표 판정 자체는 클라이언트 신뢰 영역이다.
 */
export function validReport(mini,input,now){
  const rule=roundRules[mini.game];
  return now>=mini.startedAt && !!rule.limitMs && ['complete','timeout'].includes(input.outcome) &&
    Number.isInteger(input.score) && input.score>=0 && input.score<=rule.goal &&
    Number.isInteger(input.elapsedMs) && input.elapsedMs>=0 && input.elapsedMs<=rule.limitMs &&
    input.elapsedMs<=now-mini.startedAt+500 &&
    (input.outcome==='complete'?input.score===rule.goal:now>=mini.deadline && input.score<rule.goal);
}

/**
 * @param {object} room 현재 방. @param {object|undefined} contest 서버 대결. @param {number} now Unix ms.
 * 무응답을 마감하고 순위/금화를 확정한다. phase를 바꾸므로 폴링·중복 요청은 두 번 지급하지 않는다.
 */
export function advanceMinigame(room,contest,now){
  if(room.phase!=='minigame')return;
  const mini=room.minigame;
  if(contest && now>=mini.startedAt){
    advanceContest(contest,now);
    if(now>=mini.deadline+resultGraceMs){
      // 모두 접속을 끊었다 복귀해도 이미 지난 라운드를 추가로 기다리지 않는다.
      while(!contest.done)advanceContest(contest,Math.max(now,contest.deadline));
    }
    if(contest.done)for(const member of mini.members){
      if(member.result==='skip')continue;
      member.result='complete';
      member.score=contest.players.find(p=>p.name===member.name)?.score??0;
      member.elapsedMs=Math.max(0,Math.min(now-mini.startedAt,mini.deadline-mini.startedAt));
    }
  }
  if(now>=mini.deadline+resultGraceMs)for(const member of mini.members){
    if(member.result)continue;
    member.result='timeout';member.score=0;member.elapsedMs=mini.deadline-mini.startedAt;
  }
  if(!mini.members.every(p=>p.result))return;
  mini.results=rankMinigame(mini.members,!!contest);
  for(const entry of mini.results){
    const player=room.players.find(p=>p.name===entry.name);
    player.gold+=entry.gold;player.walletRevision++;
  }
  room.phase='minigame-results';
}
