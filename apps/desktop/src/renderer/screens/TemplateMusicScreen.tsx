import { templateAvailability, type MusicAnalysis, type Project, type Template } from '@kynepix/core';
import { formatTime } from '../lib/format';
import { catalog } from '../lib/templates';
import type { MusicState } from './Editor';

interface Props {
  project: Project;
  music: MusicState;
  musicMessage: string | null;
  analysis?: MusicAnalysis;
  planDuration?: number;
  onTemplate: (t: Template) => void;
  onAddMusic: () => void;
  onRemoveMusic: () => void;
  onRelinkMusic: () => void;
  onLength: (seconds: number) => void;
}

export function TemplateMusicScreen({ project, music, musicMessage, analysis, planDuration, onTemplate, onAddMusic, onRemoveMusic, onRelinkMusic, onLength }: Props) {
  const current = catalog.templates.find((t) => t.id === project.templateId);
  const length = project.length ?? current?.timing.suggestedLength ?? 60;
  return (
    <section className="screen template-screen" aria-label="Template and music">
      <h2>Template</h2>
      <ul className="template-list" aria-label="Templates">
        {catalog.templates.map((t) => {
          const a = templateAvailability(t, project.photos.length);
          return (
            <li key={t.id}>
              <button className={`template-card ${t.id === project.templateId ? 'selected' : ''}`} aria-pressed={t.id === project.templateId} disabled={!a.available} onClick={() => onTemplate(t)}>
                <strong>{t.name}</strong>
                <span>{t.description}</span>
                {!a.available && <em className="unavailable">Unavailable: {a.reason}</em>}
              </button>
            </li>
          );
        })}
      </ul>

      <h2>Music</h2>
      <div className="music" data-testid="music">
        {music.status === 'none' && <p>No music. The video is {formatTime(length)} long.</p>}
        {music.status === 'loading' && <p>Reading {music.name}…</p>}
        {music.status === 'analysing' && <p role="status">Finding the beat in {music.name}…</p>}
        {music.status === 'missing' && (
          <p className="message error">
            {music.name} is missing from its original place. <button onClick={onRelinkMusic}>Locate folder…</button>
          </p>
        )}
        {music.status === 'ready' && (
          <div>
            <p data-testid="music-name">
              ♪ {music.name} · {formatTime(music.loaded.buffer.duration)}
              {analysis?.beatReliable ? ` · ${Math.round(analysis.tempo)} BPM` : ''}
            </p>
            {analysis && !analysis.beatReliable && (
              <p className="message warn" data-testid="beat-unavailable">
                Beat sync isn’t available for this track: Kynepix couldn’t find a steady beat, so camera moves follow the template’s own timing and the music’s energy.
              </p>
            )}
            {analysis?.beatReliable && <p className="hint">Camera moves start on the beat; motion follows the music’s energy.</p>}
            {planDuration !== undefined && <p className="hint">The video follows the song: {formatTime(planDuration)}.</p>}
          </div>
        )}
        {musicMessage && (
          <p className="message error" data-testid="music-error">
            {musicMessage}
          </p>
        )}
        <div className="toolbar">
          <button className="primary" onClick={onAddMusic} disabled={music.status === 'loading' || music.status === 'analysing'}>
            {project.music ? 'Replace music…' : 'Add music…'}
          </button>
          {project.music && <button onClick={onRemoveMusic}>Remove music</button>}
        </div>
      </div>

      {!project.music && (
        <label className="length">
          Video length: {formatTime(length)}
          <input type="range" min={15} max={600} step={5} value={length} aria-label="Video length in seconds" onChange={(e) => onLength(Number(e.target.value))} />
        </label>
      )}
    </section>
  );
}
