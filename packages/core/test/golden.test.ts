// Golden plans (design.md, Decision 13): fixed inputs with committed expected
// plans. A planner change that alters any video shows up as a diff here.
// Regenerate intentionally with: UPDATE_GOLDEN=1 pnpm --filter @kynepix/core test
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generatePlan } from '../src/plan/planner';
import type { MusicTiming, PlanInputs } from '../src/plan/types';
import { validateTemplate } from '../src/template/validate';
import { photos } from './fixtures/photos';

const raw = JSON.parse(readFileSync(new URL('../../templates/collage-plane.json', import.meta.url), 'utf8')) as unknown;
const v = validateTemplate(raw);
if (!v.ok) throw new Error('collage-plane.json is invalid');
const template = v.template;

const clickTrack: MusicTiming = {
  duration: 90,
  beats: Array.from({ length: 180 }, (_, i) => i * 0.5),
  beatReliable: true,
  energy: Array.from({ length: 900 }, (_, i) => (i < 300 ? 0.2 : 0.9)),
  energyRate: 10,
};

const cases: Record<string, PlanInputs> = {
  'collage-12-landscape': { photos: photos(12), seed: 1, aspect: '16:9', length: 60 },
  'collage-30-portrait-pinned': { photos: photos(30), seed: 99, aspect: '9:16', length: 150, pinnedFirst: 'p010', pinnedLast: 'p020' },
  'collage-20-square-music-reroll': { photos: photos(20), seed: 2024, aspect: '1:1', music: clickTrack, moveSeeds: { 3: 555 } },
};

describe('golden plans', () => {
  it.each(Object.keys(cases))('%s matches its committed plan', (name) => {
    const r = generatePlan(template, cases[name]!);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const file = new URL(`./golden/${name}.json`, import.meta.url);
    const actual = JSON.stringify(r.plan, null, 1) + '\n';
    if (process.env.UPDATE_GOLDEN || !existsSync(file)) writeFileSync(file, actual);
    expect(actual).toBe(readFileSync(file, 'utf8'));
  });
});
