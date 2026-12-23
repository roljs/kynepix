import type { Rng } from '../random/pcg';
import type { NumberParam } from '../template/schema';

/** Resolves a template parameter to a concrete number using the given random stream. */
export function resolveParam(param: NumberParam, rng: Rng): number {
  if (typeof param === 'number') return param;
  if ('choices' in param) return rng.pick(param.choices);
  return rng.range(param.min, param.max);
}

/** The middle of a parameter's possible values, for estimates that must not consume randomness. */
export function paramMidpoint(param: NumberParam): number {
  if (typeof param === 'number') return param;
  if ('choices' in param) return param.choices.reduce((s, v) => s + v, 0) / param.choices.length;
  return (param.min + param.max) / 2;
}

/** The largest value a parameter can take. */
export function paramMax(param: NumberParam): number {
  if (typeof param === 'number') return param;
  if ('choices' in param) return Math.max(...param.choices);
  return param.max;
}

/** The smallest value a parameter can take. */
export function paramMin(param: NumberParam): number {
  if (typeof param === 'number') return param;
  if ('choices' in param) return Math.min(...param.choices);
  return param.min;
}
