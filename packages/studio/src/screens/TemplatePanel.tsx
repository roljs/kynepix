import { settingValue, templateAvailability, type Project, type SettingValues, type Template, type TemplateSetting } from '@kynepix/core';
import { generationBlocker } from '../importRules';
import { Icon, type IconName } from '../components/icons';
import { Slider } from '../components/Slider';
import { Step } from '../components/Step';
import { catalog } from '../lib/templates';

interface Props {
  project: Project;
  locked: boolean;
  onSelect: (t: Template) => void;
  /** undefined: back to the template's own settings. */
  onSettings: (t: Template, values: SettingValues | undefined) => void;
}

const ICONS: Record<string, IconName> = { 'collage-plane': 'collage', 'kinetic-mosaic': 'mosaic', 'assembly-point': 'pieces', mobile: 'mobile', 'endless-stairs': 'stairs', 'infinite-zoom': 'nested', flock: 'bird', shapeshifter: 'swap', 'point-cloud': 'particles' };

export function TemplatePanel({ project, locked, onSelect, onSettings }: Props) {
  return (
    <Step id="template" name="Template" number="02" title="Template" aside={<span className="hint">Select to preview</span>} summary={catalog.templates.find((t) => t.id === project.templateId)?.name}>
      <ul className="template-list" aria-label="Templates">
        {catalog.templates.map((t) => {
          // With too few photos for any video, a template can still be chosen and previewed.
          const a = generationBlocker(project.photos.length) ? { available: true as const } : templateAvailability(t, project.photos.length);
          const selected = t.id === project.templateId;
          return (
            <li key={t.id}>
              <button className={`template-card ${selected ? 'selected' : ''}`} aria-pressed={selected} disabled={locked || !a.available} title={t.description} onClick={() => onSelect(t)}>
                <span className="template-mark">
                  <Icon name={ICONS[t.id] ?? 'collage'} size={20} />
                </span>
                <span className="template-text">
                  <strong>{t.name}</strong>
                  <span>{t.description}</span>
                  {!a.available && <em className="unavailable">Unavailable: {a.reason}</em>}
                </span>
                {selected && (
                  <span className="tick">
                    <Icon name="check" size={14} />
                  </span>
                )}
              </button>
              {selected && !!t.settings?.length && <Settings template={t} values={project.templateSettings?.[t.id]} locked={locked} onChange={(values) => onSettings(t, values)} />}
            </li>
          );
        })}
      </ul>
    </Step>
  );
}

interface SettingsProps {
  template: Template;
  values: SettingValues | undefined;
  locked: boolean;
  onChange: (values: SettingValues | undefined) => void;
}

function Settings({ template, values, locked, onChange }: SettingsProps) {
  const set = (s: TemplateSetting, v: string | number) => onChange({ ...values, [s.id]: v });
  const changed = template.settings!.some((s) => settingValue(s, values) !== s.default);
  return (
    <div className="settings" role="group" aria-label={`${template.name} settings`}>
      {template.settings!.map((s) => {
        const v = settingValue(s, values);
        if (s.kind === 'choice')
          return (
            <label key={s.id} className="field">
              <span>{s.label}</span>
              <select value={v} disabled={locked} onChange={(e) => set(s, e.target.value)}>
                {s.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          );
        return <Slider key={s.id} label={s.label} ends={s.ends} min={s.min} max={s.max} step={s.step} value={v as number} disabled={locked} onChange={(x) => set(s, x)} />;
      })}
      {changed && (
        <button className="link" disabled={locked} onClick={() => onChange(undefined)}>
          Back to the template’s own settings
        </button>
      )}
    </div>
  );
}
