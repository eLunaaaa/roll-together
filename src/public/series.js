/**
 * 보드와 서버가 공유하는 시리즈 규칙. 선택 가능한 판수, 순위별 별, 주사위 연출 시간(ms)을 정의한다.
 */
export const roundOptions = [1, 2, 3, 4, 5];
export const starsByPlace = [3, 2, 1];

// Shared by the board, reduced-motion presentation and the final podium transition.
export const rollTiming = Object.freeze({toss:1350, reveal:850, step:320, landing:350});
export const movementStart = rollTiming.toss + rollTiming.reveal;
/**
 * 던지기 시작부터 착지까지 걸리는 시간을 계산한다.
 * @param {{from:number,to:number}} roll 출발과 도착 칸 인덱스.
 * @returns {number} 총 연출 시간(ms).
 */
export const rollDuration = roll => movementStart + (roll.to-roll.from)*rollTiming.step + rollTiming.landing;
