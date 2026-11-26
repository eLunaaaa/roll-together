export const roundOptions = [1, 2, 3, 4, 5];
export const starsByPlace = [3, 2, 1];

// Shared by the board, reduced-motion presentation and the final podium transition.
export const rollTiming = Object.freeze({toss:1350, reveal:850, step:320, landing:350});
export const movementStart = rollTiming.toss + rollTiming.reveal;
export const rollDuration = roll => movementStart + (roll.to-roll.from)*rollTiming.step + rollTiming.landing;
