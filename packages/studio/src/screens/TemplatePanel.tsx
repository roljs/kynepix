import { settingValue, templateAvailability, type CheckedPackage, type Project, type SettingValue, type SettingValues, type Template, type TemplateSetting } from '@kynepix/core';
import { useEffect, useState } from 'react';
import { generationBlocker } from '../importRules';
import { Icon, type IconName } from '../components/icons';
import { Slider } from '../components/Slider';
import { Step } from '../components/Step';
import { bridge } from '../lib/bridge';
import { addTemplate, allTemplates, developFrom, importedTemplate, importEffect, isBuiltIn, readTemplate, removeTemplate, templateFile, useTemplateVersion } from '../lib/templates';

interface Props {
  project: Project;
  locked: boolean;
  onSelect: (t: Template) => void;
  /** undefined: back to the template's own settings. */
  onSettings: (t: Template, values: SettingValues | undefined) => void;
  onSounds: (sounds: { on: boolean; volume: number }) => void;
}

const ICONS: Record<string, IconName> = { 'collage-plane': 'collage', 'kinetic-mosaic': 'mosaic', 'assembly-point': 'pieces', mobile: 'mobile', 'endless-stairs': 'stairs', 'infinite-zoom': 'nested', flock: 'bird', shapeshifter: 'swap', 'point-cloud': 'particles' };

/** Whether a project plays its template's sounds, and how loud: on by default only without music. */
export const templateSoundsOf = (project: Project) => project.templateSounds ?? { on: !project.music, volume: 0.7 };

export function TemplatePanel({ project, locked, onSelect, onSettings, onSounds }: Props) {
  useTemplateVersion();
  const templates = allTemplates();
  const current = templates.find((t) => t.id === project.templateId);
  const [adding, setAdding] = useState(false);
  return (
    <Step id="template" name="Template" number="02" title="Template" aside={<span className="hint">Select to preview</span>} summary={current?.name}>
      {!current && (
        <p className="message warn" role="alert">
          This project’s template, {project.templateFrom ? `“${project.templateFrom.name}” by ${project.templateFrom.author}` : `“${project.templateId}”`}, is not on this device. Add it from its file, or choose another.
        </p>
      )}
      <ul className="template-list" aria-label="Templates">
        {templates.map((t) => {
          // With too few photos for any video, a template can still be chosen and previewed.
          const a = generationBlocker(project.photos.length) ? { available: true as const } : templateAvailability(t, project.photos.length);
          const selected = t.id === project.templateId;
          const entry = importedTemplate(t.id);
          return (
            <li key={t.id}>
              <button className={`template-card ${selected ? 'selected' : ''}`} aria-pressed={selected} disabled={locked || !a.available} title={t.description} onClick={() => onSelect(t)}>
                <span className="template-mark">
                  <Icon name={ICONS[t.id] ?? (entry ? 'plus' : 'collage')} size={20} />
                </span>
                <span className="template-text">
                  <strong>{t.name}</strong>
                  <span>{t.description}</span>
                  {entry && (
                    <em className="from">
                      {entry.development ? 'In development' : `By ${entry.pkg.manifest.author.name}`} · version {t.version}
                      {entry.pkg.code ? ' · runs its own code' : ''}
                    </em>
                  )}
                  {!a.available && <em className="unavailable">Unavailable: {a.reason}</em>}
                </span>
                {selected && (
                  <span className="tick">
                    <Icon name="check" size={14} />
                  </span>
                )}
              </button>
              {selected && !!t.settings?.length && <Settings template={t} values={project.templateSettings?.[t.id]} locked={locked} onChange={(values) => onSettings(t, values)} />}
              {selected && !!t.sounds?.length && <Sounds value={templateSoundsOf(project)} locked={locked} onChange={onSounds} />}
              {selected && <TemplateActions template={t} locked={locked} />}
            </li>
          );
        })}
      </ul>
      {adding ? <AddTemplate onDone={() => setAdding(false)} /> : (
        <button className="add-template" disabled={locked} onClick={() => setAdding(true)}>
          <Icon name="plus" size={16} /> Add a template
        </button>
      )}
    </Step>
  );
}

function TemplateActions({ template, locked }: { template: Template; locked: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // How many projects use it, said before it is removed (specs/template-packages: Updating and removing).
  const [users, setUsers] = useState<number | null>(null);
  useEffect(() => {
    if (!confirm) return;
    let live = true;
    void (async () => {
      const list = await bridge.projects.list();
      const projects = await Promise.all(list.map((p) => bridge.projects.load(p.id).catch(() => undefined)));
      if (live) setUsers(projects.filter((p) => p?.templateId === template.id).length);
    })();
    return () => {
      live = false;
    };
  }, [confirm, template.id]);
  const entry = importedTemplate(template.id);
  const save = async () => {
    const file = templateFile(template.id)!;
    try {
      if (await bridge.templates.saveAs(file.fileName, file.bytes)) setMessage(`Saved as ${file.fileName}`);
    } catch (err) {
      setMessage(`It could not be saved: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  return (
    <div className="template-actions">
      {confirm ? (
        <div className="confirm" role="alert">
          <p>
            Remove “{template.name}” from this device?{' '}
            {users === null ? '' : users === 0 ? 'No project uses it.' : `${users === 1 ? 'One project uses' : `${users} projects use`} it: ${users === 1 ? 'it keeps' : 'they keep'} ${users === 1 ? 'its' : 'their'} settings, and ${users === 1 ? 'works' : 'work'} again once it is added back.`}
          </p>
          <button className="danger" onClick={() => void removeTemplate(bridge, template.id)}>
            Remove template
          </button>
          <button onClick={() => setConfirm(false)}>Keep</button>
        </div>
      ) : (
        <>
          <button className="link" disabled={locked} onClick={() => void save()}>
            Save as a file to share
          </button>
          {entry && !isBuiltIn(template.id) && (
            <button className="link" disabled={locked} onClick={() => setConfirm(true)}>
              {entry.development ? 'Stop developing' : 'Remove from this device'}
            </button>
          )}
        </>
      )}
      {message && <p className="hint">{message}</p>}
    </div>
  );
}

/** Where the AI kit is: everything a model needs to write a template (specs/template-ai-kit). */
const KIT_URL = 'https://kynepix.web.app/kit/';

type Reading = { status: 'idle' } | { status: 'problems'; errors: string[] } | { status: 'ready'; pkg: CheckedPackage } | { status: 'developing'; folder: string; errors: string[] };

/** Adding a template from a file or from text, after the user has seen what it is (specs/studio-interface: Managing templates). */
function AddTemplate({ onDone }: { onDone: () => void }) {
  const [reading, setReading] = useState<Reading>({ status: 'idle' });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const read = (name: string, bytes: Uint8Array) => {
    const r = readTemplate(name, bytes);
    setReading(r.ok ? { status: 'ready', pkg: r.value } : { status: 'problems', errors: r.errors.map((e) => (e.path ? `${e.path}: ${e.message}` : e.message)) });
  };
  const pick = async () => {
    const file = await bridge.templates.pick();
    if (file) read(file.name, file.bytes);
  };
  const add = async (pkg: CheckedPackage) => {
    setBusy(true);
    try {
      await addTemplate(bridge, pkg);
      onDone();
    } catch (err) {
      setReading({ status: 'problems', errors: [`It could not be kept: ${err instanceof Error ? err.message : String(err)}`] });
    } finally {
      setBusy(false);
    }
  };
  const develop = async () => {
    const folder = await bridge.templates.develop!((files) => {
      const problem = (files as { problem?: unknown }).problem;
      const r = typeof problem === 'string' ? { ok: false as const, errors: [{ path: 'folder', message: problem }] } : developFrom(files);
      setReading((was) => (was.status === 'developing' ? { ...was, errors: r.ok ? [] : r.errors.map((e) => `${e.path}: ${e.message}`) } : was));
    });
    if (folder) setReading({ status: 'developing', folder, errors: [] });
  };

  if (reading.status === 'developing')
    return (
      <div className="add-panel" role="region" aria-label="Development mode">
        <p>
          <strong>Development mode.</strong> Watching {reading.folder}: the template changes as you save its files.
        </p>
        {reading.errors.length > 0 && <Problems errors={reading.errors} />}
        <button
          onClick={() => {
            void bridge.templates.stopDeveloping?.();
            onDone();
          }}
        >
          Stop watching
        </button>
      </div>
    );

  if (reading.status === 'ready') {
    const { pkg } = reading;
    const { replaces, older } = importEffect(pkg);
    return (
      <div className="add-panel" role="region" aria-label="Add this template?">
        <p>
          <strong>{pkg.template.name}</strong> · version {pkg.template.version} · by {pkg.manifest.author.name}
        </p>
        <p className="hint">{pkg.template.description}</p>
        {pkg.code && <p className="hint">It runs its own code to draw the video, in a sandbox: it cannot see your files or projects, and cannot reach the internet.</p>}
        {pkg.code && bridge.host.smallDevice && (
          <p className="message warn">Templates with their own code can be slow on a phone, and some may not work. The preview starts at a lower quality.</p>
        )}
        {!!pkg.template.sounds?.length && <p className="hint">It has sounds of its own, which you can turn off.</p>}
        {replaces && <p className="message warn">This replaces version {replaces.pkg.template.version}{older ? ', which is newer' : ''}.</p>}
        <div className="actions">
          <button className="primary" disabled={busy} onClick={() => void add(pkg)}>
            {replaces ? 'Replace template' : 'Add template'}
          </button>
          <button onClick={onDone}>Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div className="add-panel" role="region" aria-label="Add a template">
      <p className="hint">A template is a single .kxt file. To have an AI model write one, give it this address, which tells it everything: {KIT_URL}</p>
      <div className="actions">
        <button className="primary" onClick={() => void pick()}>
          Choose a template file…
        </button>
        {bridge.templates.develop && <button onClick={() => void develop()}>Develop from a folder…</button>}
        <button onClick={onDone}>Cancel</button>
      </div>
      <label className="field">
        <span>Or paste a template’s text</span>
        <textarea rows={4} value={text} spellCheck={false} placeholder="```json file=manifest.json …" onChange={(e) => setText(e.target.value)} />
      </label>
      <button disabled={!text.trim()} onClick={() => read('pasted.kxt.md', new TextEncoder().encode(text))}>
        Read the text
      </button>
      {reading.status === 'problems' && <Problems errors={reading.errors} />}
    </div>
  );
}

function Problems({ errors }: { errors: string[] }) {
  return (
    <div className="message error" role="alert">
      <p>This template cannot be used:</p>
      <ul>
        {errors.slice(0, 8).map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
      {errors.length > 8 && <p>…and {errors.length - 8} more.</p>}
    </div>
  );
}

function Sounds({ value, locked, onChange }: { value: { on: boolean; volume: number }; locked: boolean; onChange: (v: { on: boolean; volume: number }) => void }) {
  return (
    <div className="settings" role="group" aria-label="Template sounds">
      <label className="switch">
        <input type="checkbox" checked={value.on} disabled={locked} onChange={(e) => onChange({ ...value, on: e.target.checked })} />
        <span>
          <strong>Template sounds</strong>
          <span className="hint">{value.on ? 'Played with the video, below the music' : 'Off'}</span>
        </span>
      </label>
      {value.on && <Slider label="Volume of the sounds" min={0} max={1} step={0.05} value={value.volume} disabled={locked} onChange={(volume) => onChange({ ...value, volume })} />}
    </div>
  );
}

interface SettingsProps {
  template: Template;
  values: SettingValues | undefined;
  locked: boolean;
  onChange: (values: SettingValues | undefined) => void;
}

function Settings({ template, values, locked, onChange }: SettingsProps) {
  const set = (s: TemplateSetting, v: SettingValue) => onChange({ ...values, [s.id]: v });
  const settings = template.settings!;
  const changed = settings.some((s) => settingValue(s, values) !== s.default);
  const groups = [...new Set(settings.map((s) => s.group))];
  const control = (s: TemplateSetting) => {
    const v = settingValue(s, values);
    if (s.kind === 'choice')
      return (
        <label key={s.id} className="field">
          <span>{s.label}</span>
          <select value={v as string} disabled={locked} onChange={(e) => set(s, e.target.value)}>
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      );
    if (s.kind === 'switch')
      return (
        <label key={s.id} className="switch">
          <input type="checkbox" checked={v as boolean} disabled={locked} onChange={(e) => set(s, e.target.checked)} />
          <span>
            <strong>{s.label}</strong>
          </span>
        </label>
      );
    if (s.kind === 'color')
      return (
        <label key={s.id} className="field colour">
          <span>{s.label}</span>
          <input type="color" value={v as string} disabled={locked} onChange={(e) => set(s, e.target.value)} />
        </label>
      );
    return <Slider key={s.id} label={s.label} ends={s.ends} min={s.min} max={s.max} step={s.step} value={v as number} disabled={locked} onChange={(x) => set(s, x)} />;
  };
  return (
    <div className="settings" role="group" aria-label={`${template.name} settings`}>
      {groups.map((g) =>
        g === undefined ? (
          settings.filter((s) => s.group === undefined).map(control)
        ) : (
          <details key={g} className="setting-group" open>
            <summary>{g}</summary>
            {settings.filter((s) => s.group === g).map(control)}
          </details>
        ),
      )}
      {changed && (
        <button className="link" disabled={locked} onClick={() => onChange(undefined)}>
          Back to the template’s own settings
        </button>
      )}
    </div>
  );
}
