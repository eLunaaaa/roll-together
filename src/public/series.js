/**
 * 보드와 서버가 공유하는 시리즈 규칙. 선택 가능한 판수와 주사위 연출 시간(ms)을 정의한다.
 */
export const roundOptions = [1, 2, 3, 4, 5];

// Shared by the board, reduced-motion presentation and the final podium transition.
export const rollTiming = Object.freeze({toss:1350, reveal:850, step:320, landing:350});
export const movementStart = rollTiming.toss + rollTiming.reveal;
/**
 * 던지기 시작부터 착지까지 걸리는 시간을 계산한다.
 * @param {{from:number,to:number,continuation?:boolean}} roll 출발·도착 칸. continuation이면 상점 이후의 이동만 계산한다.
 * @returns {number} 총 연출 시간(ms).
 */
export const rollDuration = roll => (roll.continuation?0:movementStart) + (roll.to-roll.from)*rollTiming.step + rollTiming.landing;
