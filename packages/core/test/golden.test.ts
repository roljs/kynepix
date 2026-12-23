// Golden plans (design.md, Decision 13): fixed inputs with committed expected
// plans. A planner change that alters any video shows up as a diff here.
// Regenerate intentionally with: UPDATE_GOLDEN=1 pnpm --filter @kynepix/core test
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generatePlan } from '../src/plan/planner';
import type { MusicTiming, PlanInputs } from '../src/plan/types';
import type { SettingValues } from '../src/template/settings';
import { validateTemplate } from '../src/template/validate';
import { photos } from './fixtures/photos';

function template(id: string) {
  const v = validateTemplate(JSON.parse(readFileSync(new URL(`../../templates/${id}.json`, import.meta.url), 'utf8')));
  if (!v.ok) throw new Error(`${id}.json is invalid`);
  return v.template;
}

const clickTrack: MusicTiming = {
  duration: 90,
  beats: Array.from({ length: 180 }, (_, i) => i * 0.5),
  beatReliable: true,
  energy: Array.from({ length: 900 }, (_, i) => (i < 300 ? 0.2 : 0.9)),
  energyRate: 10,
};

const cases: Record<string, PlanInputs & { template?: string; settings?: SettingValues }> = {
  'collage-12-landscape': { photos: photos(12), seed: 1, aspect: '16:9', length: 60 },
  'collage-30-portrait-pinned': { photos: photos(30), seed: 99, aspect: '9:16', length: 150, pinnedFirst: 'p010', pinnedLast: 'p020' },
  'collage-20-square-music-reroll': { photos: photos(20), seed: 2024, aspect: '1:1', music: clickTrack, moveSeeds: { 3: 555 } },
  'collage-12-sphere-dates': { photos: photos(12), seed: 4, aspect: '16:9', length: 60, order: 'date-taken', settings: { shape: 'sphere' } },
  'kinetic-mosaic-12': { template: 'kinetic-mosaic', photos: photos(12), seed: 5, aspect: '16:9', length: 60 },
  'assembly-point-12': { template: 'assembly-point', photos: photos(12), seed: 6, aspect: '16:9', length: 60 },
  'mobile-12': { template: 'mobile', photos: photos(12), seed: 7, aspect: '16:9', length: 80 },
  'endless-stairs-12-turning': { template: 'endless-stairs', photos: photos(12), seed: 8, aspect: '16:9', length: 80, settings: { gravity: 'turning' } },
  'infinite-zoom-12-out': { template: 'infinite-zoom', photos: photos(12), seed: 9, aspect: '9:16', length: 80, settings: { direction: 'out' } },
  'infinite-zoom-12-pixel-music': { template: 'infinite-zoom', photos: photos(12), seed: 10, aspect: '16:9', music: clickTrack, settings: { size: 'pixel' } },
  'flock-12': { template: 'flock', photos: photos(12), seed: 11, aspect: '16:9', length: 80 },
  'point-cloud-12': { template: 'point-cloud', photos: photos(12), seed: 13, aspect: '16:9', length: 80 },
  'shapeshifter-12': { template: 'shapeshifter', photos: photos(12), seed: 12, aspect: '16:9', length: 60 },
};

describe('golden plans', () => {
  it.each(Object.keys(cases))('%s matches its committed plan', (name) => {
    const { template: id = 'collage-plane', settings, ...inputs } = cases[name]!;
    const r = generatePlan(template(id), inputs, settings);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const file = new URL(`./golden/${name}.json`, import.meta.url);
    const actual = JSON.stringify(r.plan, null, 1) + '\n';
    if (process.env.UPDATE_GOLDEN || !existsSync(file)) writeFileSync(file, actual);
    expect(actual).toBe(readFileSync(file, 'utf8'));
  });
});
