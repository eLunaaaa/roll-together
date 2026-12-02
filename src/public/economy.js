/** 방 공통 경제 규칙. 금화는 구매·직접 왕관 교환에 쓰며 잔액과 왕관은 판 사이에 유지한다. */
export const crownPrice=100;
export const finishGold=[80,60,45,35,30,25,20,15];
export const shopPosition=4;
export const items=[
  {id:'boost',name:'가벼운 발걸음',price:20,description:'다음 주사위 이동에 2칸 추가'},
  {id:'steady',name:'정밀 주사위',price:15,description:'다음 주사위 눈금을 3으로 고정'},
  {id:'double',name:'더블 주사위',price:30,description:'다음 턴에 주사위 두 개의 합만큼 이동'},
];
/**
 * 새 참가자의 지갑 필드를 초기화한다. 기존 금화·왕관·아이템은 덮어쓰지 않는다.
 * @param {object} player 참가자. 금화 기본값 30개, 왕관 0개, 빈 가방과 지갑 버전 0을 설정한다.
 */
export function wallet(player){
  player.gold??=30;player.crowns??=0;player.inventory??=[];player.walletRevision??=0;
}
/**
 * 왕관 수로 누적 순위를 갱신한다. 같은 왕관 수는 공동 순위이며 이름은 화면 정렬에만 쓴다.
 * @param {object} room 방. players의 지갑을 읽어 standings에 순위와 잔액을 쓴다.
 */
export function rankCrowns(room){
  room.standings=room.players.map(({name,gold,crowns})=>({name,gold,crowns}))
    .sort((a,b)=>b.crowns-a.crowns||a.name.localeCompare(b.name));
  room.standings.forEach((p,i,a)=>{p.place=i&&a[i-1].crowns===p.crowns?a[i-1].place:i+1;});
}
