// The built-in templates, with every one of their settings, for tests.
import { readFileSync } from 'node:fs';
import { generatePlan } from '../../src/plan/planner';
import type { ScenePlan, Vec3 } from '../../src/plan/types';
import type { SettingValues } from '../../src/template/settings';
import type { Template } from '../../src/template/schema';
import { validateTemplate } from '../../src/template/validate';
import { photos } from './photos';

const read = (file: string) => JSON.parse(readFileSync(new URL(`../../../templates/${file}`, import.meta.url), 'utf8')) as unknown;
export const templates = (read('index.json') as { templates: string[] }).templates.map((file) => {
  const v = validateTemplate(read(file));
  if (!v.ok) throw new Error(`${file}: ${JSON.stringify(v.errors)}`);
  return v.template;
});
export const byId = (id: string) => templates.find((t) => t.id === id)!;

export function plan(t: Template, n: number, seed: number, settings?: SettingValues, aspect: '16:9' | '9:16' = '16:9'): ScenePlan {
  const r = generatePlan(t, { photos: photos(n), seed, aspect, length: n * 6 }, settings);
  if (!r.ok) throw new Error(JSON.stringify(r.warning));
  return r.plan;
}

/** Each template as it is, and with each setting at each of its options or ends. */
export const variations: Array<[string, Template, SettingValues]> = templates.flatMap((t) => [
  [`${t.id}`, t, {}] as [string, Template, SettingValues],
  ...(t.settings ?? []).flatMap((s) =>
    (s.kind === 'choice' ? s.options.map((o) => o.value) : [s.min, s.max]).filter((v) => v !== s.default).map((v): [string, Template, SettingValues] => [`${t.id} ${s.id}=${v}`, t, { [s.id]: v }]),
  ),
]);

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const size = (a: Vec3) => Math.hypot(...a);
export const unit = (a: Vec3): Vec3 => [a[0] / size(a), a[1] / size(a), a[2] / size(a)];
