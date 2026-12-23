import type { Template } from '../../src/template/schema';

/** A small valid template used across tests. */
export function validTemplate(): Template {
  return {
    formatVersion: '1.0.0',
    id: 'test-plane',
    version: '1.0.0',
    name: 'Test Plane',
    description: 'A template used by the unit tests.',
    photoCount: { min: 5, max: 200 },
    layout: { kind: 'packed-plane', margin: 0.04, maxCrop: 0.25, rowHeightJitter: { min: 0, max: 0.3 } },
    choreography: {
      kind: 'shuffled-tour',
      order: 'shuffle',
      maxAdjacentFraction: 0.5,
      holdFill: 0.85,
      flight: { pullBack: { min: 1.6, max: 2.6 }, arcHeight: { min: 0.1, max: 0.4 }, overshoot: 0.08, roll: { min: -8, max: 8 } },
    },
    motion: {
      palette: [
        { kind: 'tilt', weight: 1, strength: { min: 0.3, max: 0.7 } },
        { kind: 'ripple', weight: 2, strength: 0.5, frequency: { choices: [2, 3, 4] } },
      ],
      energyResponse: { min: 0.5, max: 1.5 },
      stiffness: 1,
      damping: 1,
    },
    timing: { minHold: 1.5, hold: { min: 2, max: 3 }, move: { min: 1.2, max: 1.8 }, suggestedLength: 60 },
    quality: {
      high: { surfaceResolution: 256, shadows: true },
      medium: { surfaceResolution: 128, shadows: true },
      low: { surfaceResolution: 48, shadows: false },
    },
  };
}
