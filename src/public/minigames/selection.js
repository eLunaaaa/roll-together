/**
 * 보드 미니게임 칸과 이력 기반 추첨 규칙. 서버는 정수 가중치 구간에서 한 번만 추첨한다.
 * UI는 같은 칸 위치·연출 시간을 사용하고 실제 종목 판정/학습 모듈은 변경하지 않는다.
 */
export const minigamePositions=[3,6,9];
export const selectionTiming={spin:3800,reveal:1200};

/**
 * 같은 방의 출현 횟수와 최근 3회 이력으로 후보별 정수 가중치를 계산한다.
 * @param {{id:string,title:string}[]} candidates 중복 없는 게임 목록.
 * @param {string[]} history 과거 선택 ID, 오래된 순서. 판이 바뀌어도 유지한다.
 * @returns {{id:string,title:string,weight:number,probability:number}[]} 합이 1인 확률과 정수 가중치.
 */
export function selectionWeights(candidates,history=[]){
  if(!candidates.length || new Set(candidates.map(g=>g.id)).size!==candidates.length)throw new Error('추첨 후보가 비었거나 중복됐어요.');
  const recent=history.slice(-3).reverse();
  const rows=candidates.map(({id,title})=>{
    const count=history.filter(p=>p===id).length;
    const index=recent.indexOf(id);
    const factor=index<0?1:[.2,.5,.8][index];
    return {id,title,weight:Math.max(1,Math.round(1000*factor/(1+count)))};
  });
  const total=rows.reduce((sum,g)=>sum+g.weight,0);
  return rows.map(g=>({...g,probability:g.weight/total}));
}

/**
 * 난수 정수가 포함된 누적 가중치 구간의 게임을 반환한다. 브라우저에서 재추첨하지 않는다.
 * @param {ReturnType<typeof selectionWeights>} weights 양의 정수 가중치 목록.
 * @param {number} ticket 0 이상, 가중치 합 미만의 균등 난수 정수.
 * @returns {string} 선택한 종목 ID. 잘못된 난수는 예외로 처리한다.
 */
export function selectTicket(weights,ticket){
  const total=weights.reduce((sum,g)=>sum+g.weight,0);
  if(!Number.isInteger(ticket)||ticket<0||ticket>=total)throw new Error('추첨 범위를 벗어났어요.');
  for(const game of weights){ticket-=game.weight;if(ticket<0)return game.id;}
}

/**
 * 미니게임 칸 도착 시 방의 추첨 단계와 전원 연습 세션을 한 번 만든다.
 * @param {object} room 이동이 완료된 방. 다음 차례/보드 위치는 변경하지 않는다.
 * @param {string} trigger 칸을 밟은 참가자 이름.
 * @param {object[]} candidates 추첨 가능한 게임 목록.
 * @param {Function} random 정수 상한을 받아 0 이상 상한 미만을 반환하는 서버 난수 함수.
 * @param {number} startAt 이동 연출 종료 시각(서버 Unix ms).
 */
export function beginSelection(room,trigger,candidates,random,startAt){
  const history=room.gameHistory??=[];
  const options=selectionWeights(candidates,history);
  const game=selectTicket(options,random(options.reduce((sum,g)=>sum+g.weight,0)));
  room.phase='roulette';
  room.draw={game,trigger,options,startAt,stopAt:startAt+selectionTiming.spin,readyAt:startAt+selectionTiming.spin+selectionTiming.reveal,serial:room.roll.serial};
  room.minigame={game,serial:room.roll.serial,members:room.players.map(({name})=>({name,ready:false,result:null}))};
  history.push(game);
}

/**
 * 연출 종료 뒤에만 전원 연습을 연다. 다시 호출해도 준비 상태를 초기화하지 않는다.
 * @param {object} room 현재 방.
 * @param {number} now 서버 Unix 시각(ms).
 */
export function advanceSelection(room,now){
  if(room.phase==='roulette' && now>=room.draw.readyAt)room.phase='practice';
}
