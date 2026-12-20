// Real-time preview (specs/scene-rendering: Real-time preview, Preview keeps
// time under load). With music, the audio element is the clock; without, a
// wall clock is. If a frame is still rendering when the next is due, the
// player skips ahead to the current time instead of falling behind, so the
// picture never slows down or drifts from the music.
import type { WorldSimulator } from '@kynepix/core';
import type { KynepixRenderer } from './KynepixRenderer';

export interface PreviewOptions {
  /** The music, if any. Its playback position drives the preview, as long as it lasts. */
  audio?: HTMLMediaElement;
  /** The music's volume at time t, 0..1. */
  volume?: (t: number) => number;
  /** Called before each frame is drawn, to prepare the renderer for time `t`. */
  beforeFrame?: (t: number) => Promise<void>;
  /** Called with the current time after each rendered frame. */
  onFrame?: (t: number) => void;
  /** Called when playback reaches the end. */
  onEnded?: () => void;
  /** Clock source, for tests. Milliseconds. */
  now?: () => number;
}

export class PreviewPlayer {
  private playing = false;
  private clockOrigin = 0; // video time at which the wall clock started
  private wallStart = 0;
  private pausedAt = 0;
  /** The time to draw next, and the drawing under way. */
  private wanted: number | undefined;
  private drawing: Promise<void> | undefined;
  private disposed = false;
  /** Whether the music keeps the time: until it ends, if the video is longer. */
  private onMusic = false;
  private frame = 0;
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
    const audio = this.options.audio;
    if (this.onMusic && audio?.ended) {
      // The element's length can differ slightly from the plan's: the end of the music is the end of the video.
      if (audio.duration > this.duration - 0.25) return this.duration;
      this.onMusic = false;
      this.clockOrigin = Math.max(this.clockOrigin, audio.duration);
      this.wallStart = this.now();
    }
    return Math.min(this.duration, this.onMusic ? audio!.currentTime : this.clockOrigin + (this.now() - this.wallStart) / 1000);
  }

  async play(): Promise<void> {
    if (this.playing || this.disposed) return;
    if (this.pausedAt >= this.duration) this.pausedAt = 0;
    this.playing = true;
    await this.startClock(this.pausedAt);
    this.schedule();
  }

  pause() {
    if (!this.playing) return;
    this.pausedAt = this.time;
    this.playing = false;
    this.options.audio?.pause();
    cancelAnimationFrame(this.frame);
  }

  /** Jumps to time t and shows that frame; keeps playing if it was playing. */
  async seek(t: number): Promise<void> {
    const target = Math.min(this.duration, Math.max(0, t));
    this.pausedAt = target;
    if (this.playing) void this.startClock(target).catch(() => undefined);
    else if (this.options.audio) this.options.audio.currentTime = target;
    await this.drawAt(target);
  }

  /** Plays the music from time t, or only counts the time if the music is over by then. */
  private async startClock(t: number): Promise<void> {
    const audio = this.options.audio;
    this.clockOrigin = t;
    this.wallStart = this.now();
    this.onMusic = audio !== undefined && !(t >= audio.duration);
    if (!audio) return;
    if (!this.onMusic) return audio.pause();
    audio.currentTime = t;
    this.setVolume(t);
    if (audio.paused || audio.ended) await audio.play();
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
    if (t >= this.duration) {
      this.pause();
      this.pausedAt = this.duration;
      this.options.onEnded?.();
      return;
    }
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
