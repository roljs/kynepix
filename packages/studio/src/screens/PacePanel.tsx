// Pace and music: time on each photo, video length, soundtrack.
import { DEFAULT_HOLD_SECONDS, isSlideId, MAX_FADE_SECONDS, MAX_HOLD_SECONDS, MIN_HOLD_SECONDS, REACTION_STYLES, type MusicAnalysis, type MusicFade, type Project, type Reaction, type ReactionStyle, type ScenePlan } from '@kynepix/core';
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
  onFade: (fade: MusicFade) => void;
  onReaction: (reaction: Reaction) => void;
  onHold: (seconds: number) => void;
  /** undefined: as long as the photos need. */
  onLength: (seconds: number | undefined) => void;
}

const REACTIONS: Record<ReactionStyle, string> = {
  lean: 'The camera leans in',
  pop: 'Photos pop',
  wave: 'Ripples spread',
  dance: 'Photos dance',
  burst: 'Photos jump apart',
  levels: 'Sound levels',
  mix: 'Different every time',
};

const seconds = (s: number) => (s === 0 ? 'Off' : `${s} s`);

export function PacePanel({ project, music, musicMessage, analysis, plan, locked, onAddMusic, onRemoveMusic, onRelinkMusic, onFade, onReaction, onHold, onLength }: Props) {
  const hold = project.holdSeconds ?? DEFAULT_HOLD_SECONDS;
  const planDuration = plan?.duration;
  const visits = plan?.visits.filter((v) => !isSlideId(v.photoId)) ?? [];
  const holds = visits.map((v) => v.holdEnd - v.holdStart);
  const fade = project.musicFade ?? { in: 0, out: 0 };
  const reaction = project.reaction ?? { style: 'lean', strength: 1 };
  const length = project.length ?? Math.round(planDuration ?? 60);
  return (
    <section className="step" aria-label="Pace and music" id="pace">
      <header className="step-head">
        <h2 className="eyebrow">
          <b>04</b> Pace and music
        </h2>
      </header>
      {project.music ? (
        <div className="paced" data-testid="music-pace">
          <strong>The music sets the pace</strong>
          <span>
            Quick cuts in loud passages, longer looks in quiet ones{analysis?.beatReliable ? ', and every move starts on a beat' : ''}.
            {plan && ` ${new Set(visits.map((v) => v.photoId)).size} photos in ${formatTime(plan.duration)}, ${Math.min(...holds).toFixed(1)} to ${Math.max(...holds).toFixed(1)} s each.`}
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
      {project.music && (
        <div className="sound" role="group" aria-label="Sound">
          <Slider label="Fade in" name="Fade in, in seconds" output={seconds(fade.in)} min={0} max={MAX_FADE_SECONDS} step={0.5} value={fade.in} disabled={locked} onChange={(x) => onFade({ ...fade, in: x })} />
          <Slider label="Fade out" name="Fade out, in seconds" output={seconds(fade.out)} min={0} max={MAX_FADE_SECONDS} step={0.5} value={fade.out} disabled={locked} onChange={(x) => onFade({ ...fade, out: x })} />
          <label className="field">
            <span>On the beat</span>
            <select aria-label="How photos react to the sound" value={reaction.style} disabled={locked} onChange={(e) => onReaction({ ...reaction, style: e.target.value as ReactionStyle })}>
              {REACTION_STYLES.map((s) => (
                <option key={s} value={s}>
                  {REACTIONS[s]}
                </option>
              ))}
            </select>
          </label>
          {analysis && !analysis.beatReliable && reaction.style !== 'levels' && reaction.style !== 'mix' && (
            <p className="hint">This song has no steady beat to react to. “{REACTIONS.levels}” follows its sound instead.</p>
          )}
          <Slider
            label="Strength of the reaction"
            output={reaction.strength === 0 ? 'None' : `${Math.round(reaction.strength * 100)}%`}
            ends={['None', 'Wild']}
            min={0}
            max={2}
            step={0.1}
            value={reaction.strength}
            disabled={locked}
            onChange={(strength) => onReaction({ ...reaction, strength })}
          />
        </div>
      )}
    </section>
  );
}
