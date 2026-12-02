/**
 * 연습과 단체 미니게임에서 조회하는 종목 목록과 조작 안내. 각 종목은 ID, 제목, 안내 문구와 독립 세션을 만드는 create 함수를 제공한다.
 */
import { roundRules, timedSession } from './round-rules.js';
import { expansionGames } from './party-expansion.js';
import { handRaise } from './hand-raise.js';
import { scoopUp } from './control-motions.js';
import { partyGames } from './pose-party.js';
export const boardGames = [...partyGames, ...expansionGames].map(game=>({...game,
  rules:roundRules[game.id], create:()=>timedSession(game.create(),roundRules[game.id]),
}));
export const games = [handRaise, ...boardGames];
// 양손 들기는 개인 입력 테스트로 남기고 보드 추첨은 실제 게임 10종만 사용한다.


/**
 * 화면이 판정 로직과 독립적으로 조회하는 조작 안내. 시작 전 주사위도 같은 안내 틀을 쓴다.
 * @param {string} id 종목 ID. 미등록 종목은 null을 반환한다.
 * @returns {{title:string,description:string,steps:string[],demo?:object}|null} 제목·목표·순서별 조작 안내와 선택적인 손 시범 데이터.
 */
export function getGameGuide(id) {
  if (id === 'dice-throw') return {
    title:'주사위 던지기', demo:scoopUp, description:'양손으로 주사위를 던져 보세요. 손에 익을 때까지 몇 번이든 연습할 수 있어요.',
    steps:['카메라에 양쪽 어깨와 손이 보이게 앉아요.','주사위를 들듯 두 손을 낮게 모아요.','양손을 아래에서 위로 한 번 던져 올려요.'],
  };
  const game = games.find(item => item.id === id);
  if (!game) return null;
  return {title:game.title,description:game.instruction,demo:game.demo,
    steps:game.controls ? [...game.controls,...(game.rules?[game.rules.failure,game.rules.ending]:[])] : ['카메라에 양쪽 어깨와 팔이 보이게 앉아요.',game.instruction,'성공하면 다시 연습할 수 있어요.']};
}
