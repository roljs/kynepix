// Pace and music: time on each photo, video length, soundtrack.
import { DEFAULT_HOLD_SECONDS, MAX_HOLD_SECONDS, MIN_HOLD_SECONDS, type MusicAnalysis, type Project, type ScenePlan } from '@kynepix/core';
import { Icon } from '../components/icons';
import { Slider } from '../components/Slider';
import { bridge } from '../lib/bridge';
import { formatTime } from '../lib/format';
import type { MusicState } from './Editor';

interface Props {
  project: Project;
  music: MusicState;
  musicMessage: string | null;
  analysis?: MusicAnalysis;
  plan?: ScenePlan;
  locked: boolean;
  onAddMusic: () => void;
  onRemoveMusic: () => void;
  onRelinkMusic: () => void;
  onHold: (seconds: number) => void;
  /** undefined: as long as the photos need. */
  onLength: (seconds: number | undefined) => void;
}

export function PacePanel({ project, music, musicMessage, analysis, plan, locked, onAddMusic, onRemoveMusic, onRelinkMusic, onHold, onLength }: Props) {
  const hold = project.holdSeconds ?? DEFAULT_HOLD_SECONDS;
  const planDuration = plan?.duration;
  const holds = plan?.visits.map((v) => v.holdEnd - v.holdStart) ?? [];
  const length = project.length ?? Math.round(planDuration ?? 60);
  return (
    <section className="step" aria-label="Pace and music" id="pace">
      <header className="step-head">
        <h2 className="eyebrow">
          <b>03</b> Pace and music
        </h2>
      </header>
      {project.music ? (
        <div className="paced" data-testid="music-pace">
          <strong>The music sets the pace</strong>
          <span>
            Quick cuts in loud passages, longer looks in quiet ones{analysis?.beatReliable ? ', and every move starts on a beat' : ''}.
            {plan && ` ${new Set(plan.visits.map((v) => v.photoId)).size} photos in ${formatTime(plan.duration)}, ${Math.min(...holds).toFixed(1)} to ${Math.max(...holds).toFixed(1)} s each.`}
          </span>
        </div>
      ) : (
        <>
          <Slider
            label="Time on each photo"
            name="Time on each photo in seconds"
            output={project.holdSeconds === undefined ? 'Template’s own' : `${hold} s`}
            min={MIN_HOLD_SECONDS}
            max={MAX_HOLD_SECONDS}
            step={0.5}
            value={hold}
            disabled={locked}
            onChange={onHold}
          />
          <Slider
            label="Video length"
            name="Video length in seconds"
            output={project.length === undefined ? (planDuration === undefined ? 'Fits your photos' : `${formatTime(length)} · fits your photos`) : formatTime(length)}
            min={15}
            max={600}
            step={5}
            value={length}
            disabled={locked}
            onChange={onLength}
          />
          {project.length !== undefined && (
            <button className="link" disabled={locked} onClick={() => onLength(undefined)}>
              Fit the length to my photos
            </button>
          )}
        </>
      )}
      <div className="music" data-testid="music">
        <div className="music-row">
          <span className="music-mark">
            <Icon name="music" size={20} />
          </span>
          <div className="music-text">
            {music.status === 'none' && (
              <>
                <strong>No music.</strong>
                <span>Add a track and it sets the pace: the camera moves on its beat.</span>
              </>
            )}
            {music.status === 'loading' && <span>Reading {music.name}…</span>}
            {music.status === 'analysing' && <span role="status">Finding the beat in {music.name}…</span>}
            {music.status === 'missing' && <span>{music.name} {bridge.host.kind === 'web' ? 'is no longer in the browser’s storage.' : 'is missing from its original place.'}</span>}
            {music.status === 'error' && <span>{music.message}</span>}
            {music.status === 'ready' && (
              <>
                <strong data-testid="music-name">
                  {music.name} · {formatTime(music.loaded.buffer.duration)}
                  {analysis?.beatReliable ? ` · ${Math.round(analysis.tempo)} BPM` : ''}
                </strong>
                {planDuration !== undefined && <span>The video follows the song: {formatTime(planDuration)}.</span>}
              </>
            )}
          </div>
        </div>
        {music.status === 'ready' && analysis && !analysis.beatReliable && (
          <p className="message warn" data-testid="beat-unavailable">
            Beat sync isn’t available for this track: Kynepix couldn’t find a steady beat, so camera moves follow the template’s own timing and the music’s energy.
          </p>
        )}
        {musicMessage && (
          <p className="message error" data-testid="music-error">
            {musicMessage}
          </p>
        )}
        <div className="toolbar">
          {music.status === 'missing' && (
            <button className="primary" onClick={onRelinkMusic}>
              {bridge.host.folders ? 'Locate folder…' : 'Choose it again…'}
            </button>
          )}
          <button onClick={onAddMusic} disabled={locked || music.status === 'loading' || music.status === 'analysing'}>
            {project.music ? 'Replace music…' : 'Add music…'}
          </button>
          {project.music && (
            <button disabled={locked} onClick={onRemoveMusic}>
              Remove music
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
