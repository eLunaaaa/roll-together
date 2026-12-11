/** 방 설정에 표시할 봇 난이도. 정확도는 웹캠 측정값이 아닌 모의 행동 성공 확률이다. 반응 단위는 ms. */
export const botProfiles={
  easy:{name:'쉬움',accuracy:.60,reaction:[850,1500]},
  normal:{name:'보통',accuracy:.80,reaction:[450,850]},
  hard:{name:'어려움',accuracy:.95,reaction:[180,450]},
};
