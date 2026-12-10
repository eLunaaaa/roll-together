/**
 * 행운 칸의 금화 베팅 규칙. 서버가 검증·추첨·정산하고 UI는 같은 한도와 결과를 표시한다.
 * 실제 결제와 무관한 방 안의 금화만 사용한다. 당첨 반환액은 원금을 포함한 2배다.
 */
export const maxBet=30;
export const gambleDuration=3000;
export const gambleChoices={roulette:['gold','purple'],dice:['low','high']};
/**
 * 균등 표본 하나를 결과로 바꾼다. 반환 0/2배이므로 순이익 기대값은 베팅액과 무관하게 0이다.
 * @param {'roulette'|'dice'} mode 룰렛 8칸 또는 주사위 6면.
 * @param {string} choice 선택 색 또는 숫자 구간.
 * @param {number} stake 1~maxBet 정수 금화.
 * @param {Function} random 포함 최소·제외 최대를 받는 서버 정수 난수.
 * @returns {{outcome:number,win:boolean,payout:number,net:number}} 표본·당첨·원금 포함 반환·순변동.
 */
export function drawGamble(mode,choice,stake,random){
  const outcome=mode==='dice'?random(1,7):random(0,8);
  const win=mode==='dice'?(choice==='low'?outcome<=3:outcome>=4):(choice==='gold'?outcome%2===0:outcome%2===1);
  const payout=win?stake*2:0;
  return {outcome,win,payout,net:payout-stake};
}
/**
 * 현재 방문자의 단 한 번의 베팅/넘기기/확인을 처리한다. 검증 실패 시 상태를 바꾸지 않는다.
 * @param {object} room 행운 단계와 players/round를 가진 서버 방.
 * @param {string} name 로그인한 사용자.
 * @param {'gamblebet'|'gamblecontinue'} action 요청 이름.
 * @param {object} input round/serial, 베팅 시 mode/choice/stake.
 * @param {Function} random 서버 crypto.randomInt.
 * @param {number} now 서버 시각(ms).
 * @returns {void} 지갑과 gamble 결과를 한 번 갱신하거나 보존한 다음 턴으로 복귀한다.
 */
export function handleGamble(room,name,action,input,random,now){
  const g=room.gamble,player=room.players.find(p=>p.name===name);
  const reject=()=>{throw Object.assign(new Error('베팅 금액이나 현재 차례를 확인해 주세요.'),{status:409});};
  if(room.phase!=='gamble'||!g||g.name!==name||input.round!==room.round||input.serial!==g.serial||!player)reject();
  if(action==='gamblecontinue'){delete room.gamble;room.phase='game';return;}
  if(action!=='gamblebet'||g.result||!Object.hasOwn(gambleChoices,input.mode)||!gambleChoices[input.mode].includes(input.choice)||!Number.isInteger(input.stake)||input.stake<1||input.stake>maxBet||input.stake>player.gold)reject();
  const result=drawGamble(input.mode,input.choice,input.stake,random);
  player.gold+=result.net;player.walletRevision++;
  Object.assign(g,{mode:input.mode,choice:input.choice,stake:input.stake,result,startAt:now});
}
