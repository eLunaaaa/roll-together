/**
 * 조작 안내용 손 동작 데이터. 게임 판정이나 실제 관절 좌표와 분리해 흰 장갑 시범에만 사용한다.
 * 새 종목은 같은 형식의 demo 데이터를 등록하면 위치·각도·유지 시간을 별도로 정할 수 있다.
 */

/**
 * 좌우 손의 대칭 키프레임을 만든다. x·y는 360×210 안내판의 SVG 좌표이며 y는 아래로 증가한다.
 * @param {{offset:number,y:number,spread:number,angle:number}[]} frames 0~1 시점, 손 높이, 중앙에서의 간격, 회전 각도(도).
 * @returns {object[]} 각 손의 side와 {offset,x,y,rotation} 키프레임 목록.
 */
function pair(frames) {
  return [-1,1].map(side => ({side:side<0?'left':'right',
    frames:frames.map(({offset,y,spread,angle}) => ({offset,x:180+side*spread,y,rotation:side*angle}))}));
}

// 시작 자세를 잠깐 보여 준 뒤 빠르게 위로 올리고, 다시 준비 자세로 돌아온다.
export const scoopUp = {
  label:'양손을 낮게 모았다가 위로 던지기', duration:2800, direction:'up',
  cues:['낮게 모으고','위로 던지기'],
  hands:pair([
    {offset:0,y:150,spread:48,angle:-18},
    {offset:.32,y:150,spread:48,angle:-18},
    {offset:.53,y:78,spread:68,angle:10},
    {offset:.70,y:78,spread:68,angle:10},
    {offset:.9,y:150,spread:48,angle:-18},
    {offset:1,y:150,spread:48,angle:-18},
  ]),
};

// 올린 자세가 전체 시범의 1초 이상 이어져 "던지기"와 "유지"의 차이를 보여 준다.
export const raiseAndHold = {
  label:'양손을 어깨 위로 올리고 1초 유지하기', duration:3200, direction:'up',
  cues:['양손을 올리고','1초 유지'],
  hands:pair([
    {offset:0,y:155,spread:76,angle:-12},
    {offset:.17,y:155,spread:76,angle:-12},
    {offset:.36,y:78,spread:80,angle:0},
    {offset:.76,y:78,spread:80,angle:0},
    {offset:.95,y:155,spread:76,angle:-12},
    {offset:1,y:155,spread:76,angle:-12},
  ]),
};
