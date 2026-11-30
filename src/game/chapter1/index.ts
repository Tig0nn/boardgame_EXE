// Chapter 1's existing engine remains behavior-identical behind this module boundary.
export { advance, decide, roll, fundPayment, transact } from '../engine.ts'
export { createMultiCourseGame } from '../new-game.ts'
export type { GameState, Term } from '../types.ts'
