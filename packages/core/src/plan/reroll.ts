// Re-rolling (specs/scene-planning). The app supplies new seeds (from a
// cryptographic source); the core only records them so plans stay reproducible.
import { isSeed } from '../random/pcg';

export interface RollState {
  seed: number;
  /** Seed overrides for single camera moves, by move index. */
  moveSeeds: Record<number, number>;
  /** Earlier states, most recent last, for undo. */
  history: Array<{ seed: number; moveSeeds: Record<number, number> }>;
}

export const HISTORY_LIMIT = 50;

function checkSeed(seed: number) {
  if (!isSeed(seed)) throw new RangeError(`seed must be an unsigned 32-bit integer, got ${seed}`);
}

function pushed(state: RollState): RollState['history'] {
  return [...state.history, { seed: state.seed, moveSeeds: { ...state.moveSeeds } }].slice(-HISTORY_LIMIT);
}

export function initialRollState(seed: number): RollState {
  checkSeed(seed);
  return { seed, moveSeeds: {}, history: [] };
}

/** New seed for the whole video; clears single-move overrides. */
export function rerollVideo(state: RollState, newSeed: number): RollState {
  checkSeed(newSeed);
  return { seed: newSeed, moveSeeds: {}, history: pushed(state) };
}

/** New seed for one camera move only. */
export function rerollMove(state: RollState, moveIndex: number, newSeed: number): RollState {
  checkSeed(newSeed);
  if (!Number.isInteger(moveIndex) || moveIndex < 0) throw new RangeError(`invalid move index ${moveIndex}`);
  return { seed: state.seed, moveSeeds: { ...state.moveSeeds, [moveIndex]: newSeed }, history: pushed(state) };
}

/** Restores the state before the last re-roll; unchanged if there is nothing to undo. */
export function undoReroll(state: RollState): RollState {
  const prev = state.history[state.history.length - 1];
  if (!prev) return state;
  return { seed: prev.seed, moveSeeds: { ...prev.moveSeeds }, history: state.history.slice(0, -1) };
}
