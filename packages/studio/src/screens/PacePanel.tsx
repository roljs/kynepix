// Pace and music: time on each photo, video length, soundtrack.
import { DEFAULT_HOLD_SECONDS, fitsMusic, isSlideId, MAX_FADE_SECONDS, MAX_HOLD_SECONDS, MAX_LENGTH, MIN_HOLD_SECONDS, MIN_LENGTH, REACTION_STYLES, reactsToMusic, type MusicAnalysis, type MusicFade, type Project, type Reaction, type ReactionStyle, type ScenePlan } from '@kynepix/core';
import { Icon } from '../components/icons';
import { Slider } from '../components/Slider';
import { Step } from '../components/Step';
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
  /** Whether the music sets the pace and the length of the video. */
  onFit: (on: boolean) => void;
  /** Whether photos react to the music while they are shown. */
  onReactive: (on: boolean) => void;
  onReaction: (reaction: Reaction) => void;
  onHold: (seconds: number) => void;
  /** undefined: as long as the photos need. */
  onLength: (seconds: number | undefined) => void;
}

const REACTIONS: Record<ReactionStyle, string> = {
  lean: 'Zooms in',
  pop: 'Swells in the middle',
  wave: 'Ripples spread',
  dance: 'Dances',
  burst: 'Breaks into tiles',
  levels: 'Sound levels',
  mix: 'Different for every photo',
};

const seconds = (s: number) => (s === 0 ? 'Off' : `${s} s`);

export function PacePanel({ project, music, musicMessage, analysis, plan, locked, onAddMusic, onRemoveMusic, onRelinkMusic, onFade, onFit, onReactive, onReaction, onHold, onLength }: Props) {
  const hold = project.holdSeconds ?? DEFAULT_HOLD_SECONDS;
  const planDuration = plan?.duration;
  const [fits, reacts] = [fitsMusic(project), reactsToMusic(project)];
  const songLength = music.status === 'ready' ? music.loaded.buffer.duration : undefined;
  const visits = plan?.visits.filter((v) => !isSlideId(v.photoId)) ?? [];
  const holds = visits.map((v) => v.holdEnd - v.holdStart);
  const fade = project.musicFade ?? { in: 0, out: 0 };
  const reaction = project.reaction ?? { style: 'lean', strength: 1 };
  const length = project.length ?? Math.round(planDuration ?? 60);
  return (
    <Step id="pace" name="Pace and music" number="04" title="Pace and music" summary={'name' in music ? music.name : 'No music'}>
      {project.music && (
        <div className="segmented" role="group" aria-label="Pace">
          <button aria-pressed={fits} disabled={locked} onClick={() => onFit(true)}>
            Fit the song
          </button>
          <button aria-pressed={!fits} disabled={locked} onClick={() => onFit(false)}>
            My own timing
          </button>
        </div>
      )}
      {fits ? (
        <div className="paced" data-testid="music-pace">
          <strong>The music sets the pace</strong>
          <span>
            Quick cuts in loud passages, longer looks in quiet ones{analysis?.beatReliable ? '. The camera sets off on a beat and flies smoothly' : ''}.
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
            min={MIN_LENGTH}
            max={Math.min(MAX_LENGTH, Math.max(600, Math.ceil((1.5 * (planDuration ?? 0)) / 300) * 300, length))}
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
                <span>Add a track. The video can fit the song, or the song your own timing.</span>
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
                {planDuration !== undefined && songLength !== undefined && (
                  <span data-testid="song-length">
                    {fits
                      ? `The video follows the song: ${formatTime(planDuration)}.`
                      : songLength > planDuration + 0.5
                        ? `The song stops when the video ends at ${formatTime(planDuration)}.`
                        : songLength < planDuration - 0.5
                          ? `The song repeats until the video ends at ${formatTime(planDuration)}.`
                          : 'The song is as long as the video.'}
                  </span>
                )}
              </>
            )}
          </div>
        </div>
        {(fits || reacts) && music.status === 'ready' && analysis && !analysis.beatReliable && (
          <p className="message warn" data-testid="beat-unavailable">
            Beat sync isn’t available for this track: Kynepix couldn’t find a steady beat{fits ? ', so the camera sets off at the template’s own times' : ''}.{reacts ? ' Photos react to whatever stands out in the sound.' : ''}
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
          <label className="switch">
            <input type="checkbox" checked={reacts} disabled={locked} onChange={(e) => onReactive(e.target.checked)} />
            <span>
              <strong>React to the sound</strong>
              <span className="hint">{reacts ? 'Photos move with the music while they are shown full screen' : 'Photos stay still while they are shown'}</span>
            </span>
          </label>
          {reacts && (
            <>
              <label className="field">
                <span>Each photo</span>
                <select aria-label="How photos react to the sound" value={reaction.style} disabled={locked} onChange={(e) => onReaction({ ...reaction, style: e.target.value as ReactionStyle })}>
                  {REACTION_STYLES.map((s) => (
                    <option key={s} value={s}>
                      {REACTIONS[s]}
                    </option>
                  ))}
                </select>
              </label>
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
            </>
          )}
          <Slider label="Fade in" name="Fade in, in seconds" output={seconds(fade.in)} min={0} max={MAX_FADE_SECONDS} step={0.5} value={fade.in} disabled={locked} onChange={(x) => onFade({ ...fade, in: x })} />
          <Slider label="Fade out" name="Fade out, in seconds" output={seconds(fade.out)} min={0} max={MAX_FADE_SECONDS} step={0.5} value={fade.out} disabled={locked} onChange={(x) => onFade({ ...fade, out: x })} />
        </div>
      )}
    </Step>
  );
}
