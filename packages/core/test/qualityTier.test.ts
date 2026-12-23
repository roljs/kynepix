// specs/scene-rendering: Lighter drawing on phones. Scenario: Same video on a phone.
import { describe, expect, it } from 'vitest';
import { generatePlan } from '../src/plan/planner';
import { templates } from './fixtures/builtin';
import { photos } from './fixtures/photos';

describe('a phone and a computer', () => {
  it.each(templates.map((t) => [t.id, t] as const))('%s: make the same video, drawn lighter', (_, t) => {
    const make = (quality: 'high' | 'medium') => {
      const r = generatePlan(t, { photos: photos(12), seed: 5, aspect: '16:9', holdSeconds: 2, quality });
      if (!r.ok) throw new Error(JSON.stringify(r.warning));
      return r.plan;
    };
    const computer = make('high');
    const phone = make('medium');
    expect({ ...phone, quality: 'high', surface: computer.surface }).toEqual(computer);
    expect(phone.surface.resolution).toBeLessThan(computer.surface.resolution);
  });
});
