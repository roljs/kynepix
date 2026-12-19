// Real-time preview (specs/scene-rendering: Real-time preview, Preview keeps
// time under load). With music, the audio element is the clock; without, a
// wall clock is. If a frame is still rendering when the next is due, the
// player skips ahead to the current time instead of falling behind, so the
// picture never slows down or drifts from the music.
import type { WorldSimulator } from '@kynepix/core';
import type { KynepixRenderer } from './KynepixRenderer';

export interface PreviewOptions {
  /** The music, if any. Its playback position drives the preview. */
  audio?: HTMLMediaElement;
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
  private rendering = false;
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
    const t = audio ? audio.currentTime : this.clockOrigin + (this.now() - this.wallStart) / 1000;
    return Math.min(this.duration, t);
  }

  async play(): Promise<void> {
    if (this.playing) return;
    if (this.pausedAt >= this.duration) this.pausedAt = 0;
    this.playing = true;
    this.clockOrigin = this.pausedAt;
    this.wallStart = this.now();
    const audio = this.options.audio;
    if (audio) {
      audio.currentTime = this.pausedAt;
      await audio.play();
    }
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
    this.clockOrigin = target;
    this.wallStart = this.now();
    if (this.options.audio) this.options.audio.currentTime = target;
    await this.drawAt(target);
  }

  async restart(): Promise<void> {
    await this.seek(0);
  }

  /** Renders the frame for time t now (used for seeks and paused display). */
  async drawAt(t: number): Promise<void> {
    this.rendering = true;
    try {
      await this.renderer.render(this.sim.stateAt(t));
      if (this.renderDelayMs > 0) await new Promise((r) => setTimeout(r, this.renderDelayMs));
      this.stats.rendered++;
      this.options.onFrame?.(t);
    } finally {
      this.rendering = false;
    }
  }

  private schedule() {
    this.frame = requestAnimationFrame(() => void this.tick());
  }

  private async tick() {
    if (!this.playing) return;
    const t = this.time;
    if (t >= this.duration) {
      this.pause();
      this.pausedAt = this.duration;
      this.options.onEnded?.();
      return;
    }
    if (this.rendering) {
      // Still drawing the previous frame: skip this one rather than fall behind.
      this.stats.skipped++;
    } else {
      void this.drawAt(t);
    }
    this.schedule();
  }

  dispose() {
    this.pause();
  }
}
