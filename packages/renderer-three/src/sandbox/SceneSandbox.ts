// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- the plugin's module has no file of its own to import types from
/// <reference path="./virtual.d.ts" />
// The app's side of a template's sandbox (specs/template-runtime: Sandbox,
// Failures stay contained). A frame with no origin runs a worker, which runs
// the template's code with the runtime. The frame is given nothing but the
// code; the app and the worker then talk over a private channel. Anything
// that takes too long or goes wrong ends the sandbox, never the app.
import { codeAsScript } from '@kynepix/core';
import type { FrameRequest, HostMessage, MoveRequest, WorkerMessage } from './protocol';

/** The sandbox's own policy: its one script, workers only from what it makes itself, and no connections at all. */
function framePolicy(frameHash: string): string {
  return ["default-src 'none'", `script-src ${frameHash}`, 'worker-src blob:', "connect-src 'none'", "img-src 'none'", "style-src 'none'", "form-action 'none'", "base-uri 'none'"].join('; ');
}

/** A template's code failed: it is reported to the user, and the video goes on without it. */
export class TemplateFailure extends Error {
  override name = 'TemplateFailure';
}

/** How long the sandbox may take, in milliseconds, to start, and to draw one frame. */
export const LIMITS = { start: 30_000, frame: 8_000 };

/** Why a sandbox that the app ended gives no more frames. */
const ENDED = 'the template was closed';

type InitMessage = Extract<HostMessage, { type: 'init' }>;

export class SceneSandbox {
  private nextId = 1;
  private readonly waiting = new Map<number, { resolve(b: ImageBitmap): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout> }>();
  private failure?: TemplateFailure;
  private onFailure?: (e: TemplateFailure) => void;

  private constructor(
    private readonly frame: HTMLIFrameElement,
    private readonly port: MessagePort,
    readonly backend: 'webgpu' | 'webgl2',
  ) {
    port.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
      if (data.type === 'frame') {
        const w = this.waiting.get(data.id);
        if (!w) return data.bitmap.close();
        this.waiting.delete(data.id);
        clearTimeout(w.timer);
        w.resolve(data.bitmap);
      } else if (data.type === 'error') this.fail(new TemplateFailure(data.message));
    };
  }

  /** Starts a sandbox for a template's code, and the scene the plan names. The signal ends it, whether it has started or not. */
  static async open(code: string, init: Omit<InitMessage, 'type'>, { onFailure, signal }: { onFailure?: (e: TemplateFailure) => void; signal?: AbortSignal } = {}): Promise<SceneSandbox> {
    const { runtime, frameScript, frameHash } = await import('virtual:kynepix-sandbox');
    if (signal?.aborted) throw new TemplateFailure(ENDED);
    const frame = document.createElement('iframe');
    frame.sandbox.add('allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
    // The frame takes on the app's policy as well as its own: both allow its script by its hash.
    frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${framePolicy(frameHash)}"><script>${frameScript}</script>`;
    const channel = new MessageChannel();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let listener: ((e: MessageEvent) => void) | undefined;
    let abort: (() => void) | undefined;
    try {
      const ready = await new Promise<{ backend: 'webgpu' | 'webgl2' }>((resolve, reject) => {
        timer = setTimeout(() => reject(new TemplateFailure('the template took too long to start')), LIMITS.start);
        abort = () => reject(new TemplateFailure(ENDED));
        signal?.addEventListener('abort', abort);
        listener = (e: MessageEvent) => {
          if (e.source !== frame.contentWindow || typeof e.data !== 'object' || e.data === null) return;
          if (e.data.kynepixSandbox === 'ready') frame.contentWindow!.postMessage({ source: `${runtime}\n${codeAsScript(code)}`, port: channel.port2 }, '*', [channel.port2]);
          else if (e.data.kynepixSandbox === 'error') reject(new TemplateFailure(String(e.data.message)));
        };
        addEventListener('message', listener);
        channel.port1.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
          if (data.type === 'ready') resolve(data);
          else if (data.type === 'error') reject(new TemplateFailure(data.message));
        };
        document.body.append(frame);
        channel.port1.postMessage({ type: 'init', ...init } satisfies InitMessage, Object.values(init.assets));
      });
      const sandbox = new SceneSandbox(frame, channel.port1, ready.backend);
      sandbox.onFailure = onFailure;
      // Errors after starting, such as a worker that stops, also end it.
      const after = (e: MessageEvent) => {
        if (e.source === frame.contentWindow && e.data?.kynepixSandbox === 'error') sandbox.fail(new TemplateFailure(String(e.data.message)));
      };
      addEventListener('message', after);
      const end = () => sandbox.dispose();
      signal?.addEventListener('abort', end);
      sandbox.cleanup = () => {
        removeEventListener('message', after);
        signal?.removeEventListener('abort', end);
      };
      if (signal?.aborted) sandbox.dispose(); // between its start and now
      return sandbox;
    } catch (err) {
      frame.remove();
      channel.port1.close();
      throw err instanceof TemplateFailure ? err : new TemplateFailure(String(err));
    } finally {
      clearTimeout(timer);
      if (listener) removeEventListener('message', listener);
      if (abort) signal?.removeEventListener('abort', abort);
    }
  }

  private cleanup = () => {};

  get failed(): TemplateFailure | undefined {
    return this.failure;
  }

  /** Tells the template about the move whose frames come next. The images are handed over. */
  move(request: Omit<MoveRequest, 'type'>) {
    if (this.failure) throw this.failure;
    this.port.postMessage({ type: 'move', ...request } satisfies MoveRequest, [request.fromImage, request.toImage]);
  }

  /** The template's picture at a moment of the current move. */
  frameAt(request: Omit<FrameRequest, 'type' | 'id'>): Promise<ImageBitmap> {
    if (this.failure) return Promise.reject(this.failure);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.fail(new TemplateFailure('the template took too long to draw a frame')), LIMITS.frame);
      this.waiting.set(id, { resolve, reject, timer });
      this.port.postMessage({ type: 'frame', id, ...request } satisfies FrameRequest);
    });
  }

  private fail(error: TemplateFailure) {
    if (this.failure) return;
    this.end(error);
    this.onFailure?.(error);
  }

  /** Ends the sandbox. Frames still waited for are refused; that is not a failure of the template. */
  dispose() {
    if (!this.failure) this.end(new TemplateFailure(ENDED));
  }

  /** The frame goes, and with it the worker and all it holds. Nothing is left waiting. */
  private end(error: TemplateFailure) {
    this.failure = error;
    for (const w of this.waiting.values()) {
      clearTimeout(w.timer);
      w.reject(error);
    }
    this.waiting.clear();
    this.cleanup();
    this.port.close();
    this.frame.remove();
  }
}
