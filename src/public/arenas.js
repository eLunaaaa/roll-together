/**
 * 경기장별 표시 이름, 설명과 보드 경로를 정의한다. route의 [열,행] 배열은 출발부터 결승 순서이며 서버와 두 보드 화면이 같은 ID를 사용한다.
 */
/** 참가 인원별 결승 인덱스. 전원 연습·미니게임을 포함한 약 20분 목표이며 실측 보장은 아니다. */
export const courseLengths={2:90,3:60,4:45,5:34,6:28,7:24,8:21};
/**
 * 넓은 지그재그 길을 생성한다. 한 칸씩 연결하고 줄 사이에 빈 공간을 둔다.
 * @param {number} length 결승 인덱스(이동 거리).
 * @returns {number[][]} 출발을 포함한 중복 없는 [열,행] 경로.
 */
export function makeRoute(length){
  const route=[[0,0]];
  let x=0,y=0,direction=1;
  while(route.length<=length){
    if(x+direction<0||x+direction>9){
      for(let step=0;step<4&&route.length<=length;step++)route.push([x,++y]);
      direction*=-1;
    }else{ x+=direction;route.push([x,y]); }
  }
  return route;
}
/**
 * 방의 실제 참가 인원으로 코스 정보를 만든다. 경기 중 참가자는 제거하지 않아 길이가 고정된다.
 * @param {object} room players 배열을 가진 방.
 * @returns {{route:number[][],finish:number,shops:number[],minigames:number[],gambling:number[]}} 서버·2D·3D 공용 배치.
 */
export function courseFor(room){
  const finish=courseLengths[room.players.length]??45;
  const route=makeRoute(finish);
  return {route,finish,shops:route.flatMap((_,i)=>i>=4&&i<finish&&i%12===4?[i]:[]),
    gambling:route.flatMap((_,i)=>i>0&&i<finish&&i%12===0?[i]:[]),
    minigames:route.flatMap((_,i)=>i<finish&&([3,6,9].includes(i)||(i>9&&i%6===3))?[i]:[])};
}
export const arenas = {
  island: {
    name:'잔디 놀이터', description:'상점과 미니게임을 지나가는 긴 코스 · 한 판 약 20분',
    route:makeRoute(45),
  },
  meadow: {
    name:'눈꽃 마을', description:'눈꽃 길을 따라 달리는 긴 코스 · 한 판 약 20분',
    route:makeRoute(45),
  },
};
