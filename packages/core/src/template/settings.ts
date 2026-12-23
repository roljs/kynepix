// Template settings (specs/template-definition: Template settings). A setting
// is data: it names template fields and the values to put in them, so every
// template gets its controls without code.
import { templateSchema, type Template, type TemplateSetting } from './schema';

/** The user's choices for one template, by setting id. Missing ones use the template's default. */
export type SettingValues = Readonly<Record<string, SettingValue>>;
export type SettingValue = string | number | boolean;

/** A setting's current value: the user's if it is valid, otherwise the default. */
export function settingValue(setting: TemplateSetting, values: SettingValues | undefined): SettingValue {
  const v = values?.[setting.id];
  if (setting.kind === 'choice') return typeof v === 'string' && setting.options.some((o) => o.value === v) ? v : setting.default;
  if (setting.kind === 'switch') return typeof v === 'boolean' ? v : setting.default;
  if (setting.kind === 'color') return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : setting.default;
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(setting.max, Math.max(setting.min, v)) : setting.default;
}

function put(target: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split('.');
  let node = target;
  for (const k of keys.slice(0, -1)) {
    if (typeof node[k] !== 'object' || node[k] === null) node[k] = {};
    node = node[k] as Record<string, unknown>;
  }
  node[keys[keys.length - 1]!] = value;
}

/** The template with the user's settings applied. */
export function applySettings(template: Template, values: SettingValues | undefined): Template {
  if (!template.settings?.length) return template;
  const out = JSON.parse(JSON.stringify(template)) as Record<string, unknown>;
  for (const s of template.settings) {
    const v = settingValue(s, values);
    if (s.kind !== 'choice') put(out, s.path, v);
    else for (const [path, value] of Object.entries(s.options.find((o) => o.value === v)?.set ?? {})) put(out, path, value);
  }
  return out as Template;
}

/** Every option of a setting, or its two ends: the values to check a template with. */
export function settingExtremes(s: TemplateSetting): SettingValue[] {
  if (s.kind === 'choice') return s.options.map((o) => o.value);
  if (s.kind === 'slider') return [s.min, s.max];
  if (s.kind === 'switch') return [false, true];
  return ['#000000', '#ffffff'];
}

/** Problems with a template's settings: values that would make the template invalid. */
export function settingProblems(template: Template): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const s of template.settings ?? []) {
    if (seen.has(s.id)) problems.push(`duplicate setting "${s.id}"`);
    seen.add(s.id);
    if (s.kind === 'choice' && !s.options.some((o) => o.value === s.default)) problems.push(`setting "${s.id}": the default is not one of its options`);
    if (s.kind === 'slider' && !(s.min <= s.default && s.default <= s.max)) problems.push(`setting "${s.id}": the default is out of range`);
    for (const v of settingExtremes(s)) {
      const r = templateSchema.safeParse(applySettings(template, { [s.id]: v }));
      if (!r.success) problems.push(`setting "${s.id}" = ${v}: ${r.error.issues[0]!.path.join('.')}: ${r.error.issues[0]!.message}`);
    }
  }
  return problems;
}
