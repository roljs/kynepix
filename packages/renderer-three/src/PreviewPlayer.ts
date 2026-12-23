// Real-time preview (specs/scene-rendering: Real-time preview, Preview keeps
// time under load). With music, the audio element is the clock; without, a
// wall clock is. A song shorter than the video starts again when it ends, and
// the wall clock tells how often it has. If a frame is still rendering when the next is due, the
// player skips ahead to the current time instead of falling behind, so the
// picture never slows down or drifts from the music.
import type { WorldSimulator } from '@kynepix/core';
import type { KynepixRenderer } from './KynepixRenderer';
import type { SoundPlayer } from './TemplateSounds';

export interface PreviewOptions {
  /** The music, if any. Its playback position drives the preview. */
  audio?: HTMLMediaElement;
  /** The song's exact length in seconds. Defaults to what the element says. */
  songLength?: number;
  /** The music's volume at time t, 0..1. */
  volume?: (t: number) => number;
  /** Called before each frame is drawn, to prepare the renderer for time `t`. */
  beforeFrame?: (t: number) => Promise<void>;
  /** Called with the current time after each rendered frame. */
  onFrame?: (t: number) => void;
  /** Called when playback reaches the end. */
  onEnded?: () => void;
  /** Plays the template's own sounds along with the video. */
  sounds?: SoundPlayer;
  /** Clock source, for tests. Milliseconds. */
  now?: () => number;
}

/** Seconds by which the song may be shorter than the video and still end with it. */
const LENGTH_SLACK = 0.25;

export class PreviewPlayer {
  private playing = false;
  private clockOrigin = 0; // video time at which the wall clock started
  private wallStart = 0;
  private pausedAt = 0;
  /** The time to draw next, and the drawing under way. */
  private wanted: number | undefined;
  private drawing: Promise<void> | undefined;
  private disposed = false;
  private frame = 0;
  private endTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly now: () => number;
  /** Frames drawn and frames skipped because the previous one was still rendering. */
  readonly stats = { rendered: 0, skipped: 0 };
  /** Test hook: extra milliseconds added to every render, to simulate a slow device. */
  renderDelayMs = 0;

  constructor(
    private readonly renderer: KynepixRenderer,
    private readonly sim: WorldSimulator,
    private readonly options: PreviewOptions = {},
  ) {
    this.now = options.now ?? (() => performance.now());
  }

  get duration(): number {
    return this.sim.plan.duration;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /** Current video time in seconds. */
  get time(): number {
    if (!this.playing) return this.pausedAt;
    const clock = this.clockOrigin + (this.now() - this.wallStart) / 1000;
    const { audio } = this.options;
    if (!audio) return Math.min(this.duration, clock);
    // It only ends with the video: before that, it starts again. Its length can differ slightly from the plan's.
    if (audio.ended) return this.duration;
    const lap = this.repeats ? Math.max(0, Math.round((clock - audio.currentTime) / this.songLength)) : 0;
    return Math.min(this.duration, lap * this.songLength + audio.currentTime);
  }

  private get songLength(): number {
    return this.options.songLength ?? this.options.audio?.duration ?? NaN;
  }

  /** Whether the song is heard more than once. */
  private get repeats(): boolean {
    return this.songLength > 0 && this.songLength < this.duration - LENGTH_SLACK;
  }

  /** Keeps the clock and the number of times the song has been heard up to date. */
  private follow(t: number) {
    this.clockOrigin = t;
    this.wallStart = this.now();
    const { audio } = this.options;
    if (audio) audio.loop = this.repeats && (Math.floor(t / this.songLength) + 1) * this.songLength < this.duration - LENGTH_SLACK;
  }

  async play(): Promise<void> {
    if (this.playing || this.disposed) return;
    if (this.pausedAt >= this.duration) this.pausedAt = 0;
    this.playing = true;
    await this.startClock(this.pausedAt);
    this.schedule();
  }

  pause() {
    this.options.sounds?.stop();
    if (!this.playing) return;
    this.pausedAt = this.time;
    this.playing = false;
    this.options.audio?.pause();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.endTimer);
  }

  /** Jumps to time t and shows that frame; keeps playing if it was playing. */
  async seek(t: number): Promise<void> {
    this.options.sounds?.stop();
    const target = Math.min(this.duration, Math.max(0, t));
    this.pausedAt = target;
    if (this.playing) void this.startClock(target).catch(() => undefined);
    else if (this.options.audio) this.options.audio.currentTime = this.placeInSong(target);
    await this.drawAt(target);
  }

  private placeInSong(t: number): number {
    return this.repeats ? t % this.songLength : t;
  }

  /** Plays the music as it is heard at time t of the video. */
  private async startClock(t: number): Promise<void> {
    this.follow(t);
    this.watchEnd();
    const { audio } = this.options;
    if (!audio) return;
    audio.currentTime = this.placeInSong(t);
    this.setVolume(t);
    if (audio.paused !== false || audio.ended) await audio.play();
  }

  /** Nothing is drawn while the window is hidden, but the music must still stop with the video. */
  private watchEnd() {
    clearTimeout(this.endTimer);
    this.endTimer = setTimeout(() => {
      if (!this.playing) return;
      if (this.time >= this.duration) this.finish();
      else this.watchEnd();
    }, (this.duration - this.time) * 1000 + 250);
  }

  private finish() {
    this.pause();
    this.pausedAt = this.duration;
    this.options.onEnded?.();
    // A slow device may have drawn its latest frame well before the end. Not when it was started again.
    if (!this.playing && this.pausedAt === this.duration) void this.drawAt(this.duration);
  }

  async restart(): Promise<void> {
    await this.seek(0);
  }

  /**
   * Renders the frame for time t now (used for seeks and paused display).
   * Frames are drawn one at a time: of the times asked for while one is being
   * drawn, only the latest is drawn next. Resolves when nothing is left to draw.
   */
  drawAt(t: number): Promise<void> {
    this.wanted = t;
    this.drawing ??= this.drawWanted().finally(() => (this.drawing = undefined));
    return this.drawing;
  }

  private async drawWanted(): Promise<void> {
    while (this.wanted !== undefined && !this.disposed) {
      const t = this.wanted;
      this.wanted = undefined;
      await this.options.beforeFrame?.(t);
      if (this.disposed) return;
      await this.renderer.render(this.sim.stateAt(t));
      if (this.renderDelayMs > 0) await new Promise((r) => setTimeout(r, this.renderDelayMs));
      if (this.disposed) return;
      this.stats.rendered++;
      this.options.onFrame?.(t);
    }
  }

  private setVolume(t: number) {
    if (this.options.audio && this.options.volume) this.options.audio.volume = Math.min(1, Math.max(0, this.options.volume(t)));
  }

  private schedule() {
    this.frame = requestAnimationFrame(() => void this.tick());
  }

  private async tick() {
    if (!this.playing) return;
    const t = this.time;
    this.setVolume(t);
    if (t >= this.duration) return this.finish();
    this.options.sounds?.update(t);
    this.follow(t);
    if (this.drawing) {
      // Still drawing the previous frame: skip this one rather than fall behind.
      this.stats.skipped++;
    } else {
      void this.drawAt(t);
    }
    this.schedule();
  }

  dispose() {
    this.disposed = true;
    this.pause();
  }
}
