// Saving videos from a browser (specs/video-export: Saving from a browser).
import type { KynepixBridge } from '@kynepix/studio/bridge';
import type { WriteReply, WriteRequest } from './exports.worker';

type PickedFile = FileSystemFileHandle & { remove?: () => Promise<void> };
type PickerWindow = typeof window & {
  showSaveFilePicker?: (o: { suggestedName: string; types: Array<{ description: string; accept: Record<string, string[]> }> }) => Promise<PickedFile>;
};
type Body = WriteRequest extends infer R ? (R extends unknown ? Omit<R, 'id'> : never) : never;

interface Sink {
  write(position: number, data: Uint8Array<ArrayBuffer>): Promise<void>;
  finish(): Promise<void>;
  /** Stops and leaves nothing behind. */
  abort(): Promise<void>;
}

const PREFIX = 'kynepix-export-';
const DAY_MS = 24 * 3600_000;

/** `<kind>:/<number>/<name>` */
const nameOf = (path: string) => path.split('/').slice(2).join('/');

/** A file the user chose. The browser writes next to it and moves the video into place at the end. */
async function pickedSink(file: PickedFile): Promise<Sink> {
  const w = await file.createWritable();
  return {
    write: (position, data) => w.write({ type: 'write', position, data }),
    finish: () => w.close(),
    async abort() {
      await w.abort().catch(() => undefined);
      // Choosing a new name made an empty file.
      if ((await file.getFile().catch(() => undefined))?.size === 0) await file.remove?.().catch(() => undefined);
    },
  };
}

/** A file of the browser's own, handed over when it is finished. */
async function privateSink(name: string, onFinished: (f: File) => void): Promise<Sink> {
  const root = await navigator.storage.getDirectory();
  const worker = new Worker(new URL('./exports.worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, { resolve: () => void; reject: (e: Error) => void }>();
  let next = 1;
  worker.onerror = (e) => {
    for (const w of waiting.values()) w.reject(new Error(e.message || 'the video could not be written'));
    waiting.clear();
  };
  worker.onmessage = (e: MessageEvent<WriteReply>) => {
    const w = waiting.get(e.data.id);
    waiting.delete(e.data.id);
    if (e.data.error) w?.reject(new DOMException(e.data.error.message, e.data.error.name));
    else w?.resolve();
  };
  const ask = (body: Body) =>
    new Promise<void>((resolve, reject) => {
      const id = next++;
      waiting.set(id, { resolve, reject });
      worker.postMessage({ ...body, id });
    });
  const abort = async () => {
    await ask({ kind: 'close' }).catch(() => undefined);
    worker.terminate();
    await root.removeEntry(name).catch(() => undefined);
  };
  try {
    await ask({ kind: 'open', name });
  } catch (err) {
    await abort();
    throw err;
  }
  return {
    write: (position, data) => ask({ kind: 'write', position, data }),
    async finish() {
      await ask({ kind: 'close' });
      worker.terminate();
      onFinished(await (await root.getFileHandle(name)).getFile());
    },
    abort,
  };
}

function explain(err: unknown): Error {
  if (err instanceof DOMException && err.name === 'QuotaExceededError') return new Error('The disk is full, or the browser may not use more of it.');
  return err instanceof Error ? err : new Error(String(err));
}

function download(f: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  a.click();
  // The browser has started reading long before this.
  setTimeout(() => URL.revokeObjectURL(a.href), 600_000);
}

/** While a video is made: keeps the screen on, and asks before the page is closed. Returns how to stop. */
function guard(): () => void {
  let lock: WakeLockSentinel | undefined;
  let running = true;
  const stayAwake = () => {
    if (document.visibilityState !== 'visible') return;
    navigator.wakeLock?.request('screen').then(
      (l) => {
        if (running) lock = l;
        else void l.release();
      },
      () => undefined,
    );
  };
  const ask = (e: BeforeUnloadEvent) => e.preventDefault();
  stayAwake();
  document.addEventListener('visibilitychange', stayAwake);
  window.addEventListener('beforeunload', ask);
  return () => {
    running = false;
    void lock?.release();
    document.removeEventListener('visibilitychange', stayAwake);
    window.removeEventListener('beforeunload', ask);
  };
}

/** Removes videos left from earlier visits. A recent one may belong to another tab. */
async function tidy() {
  const root = (await navigator.storage.getDirectory()) as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };
  for await (const name of root.keys()) {
    if (name.startsWith(PREFIX) && Date.now() - Number(name.slice(PREFIX.length).split('-')[0]) > DAY_MS) await root.removeEntry(name).catch(() => undefined);
  }
}

export function createExports(smallDevice: boolean): KynepixBridge['export'] {
  const picked = new Map<string, PickedFile>();
  const open = new Map<number, { sink: Sink; path: string; release: () => void }>();
  /** The last video that was not saved to a chosen file, to share or download again. */
  let last: { path: string; file: File; stored: string } | undefined;
  let counter = 0;
  void tidy().catch(() => undefined);

  const canShare = (file: File) => smallDevice && !!navigator.canShare?.({ files: [file] });
  const take = (id: number) => {
    const e = open.get(id);
    if (!e) throw new Error(`no export in progress with id ${id}`);
    return e;
  };
  const stop = async (id: number) => {
    const e = open.get(id);
    if (!e) return;
    open.delete(id);
    e.release();
    await e.sink.abort();
  };
  const privateFile = async (path: string) => {
    if (last) await (await navigator.storage.getDirectory()).removeEntry(last.stored).catch(() => undefined);
    last = undefined;
    const stored = `${PREFIX}${Date.now()}-${crypto.randomUUID()}`;
    return privateSink(stored, (f) => {
      last = { path, stored, file: new File([f], nameOf(path), { type: 'video/mp4' }) };
      // A phone shares it when the user asks: the share sheet only opens from a tap.
      if (!canShare(last.file)) download(last.file);
    });
  };

  return {
    async chooseDestination(defaultName) {
      const name = `${defaultName.replace(/[<>:"/\\|?*]/g, '_').trim() || 'Kynepix video'}.mp4`;
      const show = (window as PickerWindow).showSaveFilePicker;
      if (!show) return `download:/${++counter}/${name}`;
      try {
        const file = await show.call(window, { suggestedName: name, types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }] });
        const path = `file:/${++counter}/${file.name}`;
        picked.set(path, file);
        return path;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return null;
        throw err;
      }
    },
    async begin(path) {
      const id = ++counter;
      const file = picked.get(path);
      picked.delete(path);
      try {
        const sink = await (file ? pickedSink(file) : privateFile(path));
        open.set(id, { sink, path, release: guard() });
        return id;
      } catch (err) {
        throw explain(err);
      }
    },
    async write(id, position, data) {
      try {
        await take(id).sink.write(position, data as Uint8Array<ArrayBuffer>);
      } catch (err) {
        await stop(id);
        throw explain(err);
      }
    },
    async finish(id) {
      const e = take(id);
      try {
        await e.sink.finish();
      } catch (err) {
        await stop(id);
        throw explain(err);
      }
      open.delete(id);
      e.release();
      return e.path;
    },
    abort: stop,
    saved(path) {
      const name = nameOf(path);
      if (last?.path !== path) return { text: `Saved ${name}`, action: null };
      return canShare(last.file) ? { text: `${name} is ready.`, action: 'Save or share…' } : { text: `Downloaded ${name}`, action: 'Download again' };
    },
    async reveal(path) {
      if (last?.path !== path) return;
      const { file } = last;
      if (!canShare(file)) return download(file);
      await navigator.share({ files: [file] }).catch((err: unknown) => {
        // Closing the share sheet is not an error. If sharing is refused, the video can still be downloaded.
        if (!(err instanceof DOMException && err.name === 'AbortError')) download(file);
      });
    },
  };
}
