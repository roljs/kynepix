// Writes an exported video safely (specs/video-export: no partial files).
// Bytes go to a temporary file next to the destination; only a finished
// export is renamed into place. Cancel and failure delete the temporary file.
import { promises as fs } from 'node:fs';
import type { FileHandle } from 'node:fs/promises';
import path from 'node:path';

export class ExportError extends Error {
  constructor(
    message: string,
    readonly code: 'disk-full' | 'write-failed' | 'destination-busy' | 'unknown-handle',
  ) {
    super(message);
    this.name = 'ExportError';
  }
}

interface OpenExport {
  destination: string;
  temp: string;
  handle: FileHandle;
}

type FsLike = Pick<typeof fs, 'open' | 'rename' | 'rm'>;

export class ExportWriter {
  private readonly open = new Map<number, OpenExport>();
  private next = 1;

  constructor(private readonly fsImpl: FsLike = fs) {}

  static tempPathFor(destination: string): string {
    return path.join(path.dirname(destination), `.${path.basename(destination)}.kynepix-partial`);
  }

  async begin(destination: string): Promise<number> {
    const temp = ExportWriter.tempPathFor(destination);
    const handle = await this.fsImpl.open(temp, 'w');
    const id = this.next++;
    this.open.set(id, { destination, temp, handle });
    return id;
  }

  private get(id: number): OpenExport {
    const e = this.open.get(id);
    if (!e) throw new ExportError(`no export in progress with id ${id}`, 'unknown-handle');
    return e;
  }

  async write(id: number, position: number, data: Uint8Array): Promise<void> {
    const e = this.get(id);
    try {
      let written = 0;
      while (written < data.length) {
        const r = await e.handle.write(data, written, data.length - written, position + written);
        written += r.bytesWritten;
      }
    } catch (err) {
      await this.abort(id);
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOSPC') throw new ExportError('The export failed because the disk is full.', 'disk-full');
      throw new ExportError(`The export failed while writing the video: ${(err as Error).message}`, 'write-failed');
    }
  }

  /** Moves the finished video into place, replacing an existing file (the user confirmed in the save dialog). */
  async finish(id: number): Promise<string> {
    const e = this.get(id);
    this.open.delete(id);
    try {
      await e.handle.close();
      await this.fsImpl.rename(e.temp, e.destination);
    } catch (err) {
      await this.fsImpl.rm(e.temp, { force: true }).catch(() => undefined);
      const { code, message } = err as NodeJS.ErrnoException;
      if (code === 'ENOSPC') throw new ExportError('The export failed because the disk is full.', 'disk-full');
      // Windows refuses to replace a file that is open, for example in a video player.
      if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') {
        throw new ExportError(`${path.basename(e.destination)} could not be replaced. Close any app that is using it, then export again.`, 'destination-busy');
      }
      throw new ExportError(`The export failed while saving the video: ${message}`, 'write-failed');
    }
    return e.destination;
  }

  /** Stops an export and removes its temporary file. Safe to call more than once. */
  async abort(id: number): Promise<void> {
    const e = this.open.get(id);
    if (!e) return;
    this.open.delete(id);
    await e.handle.close().catch(() => undefined);
    await this.fsImpl.rm(e.temp, { force: true });
  }

  async abortAll(): Promise<void> {
    await Promise.all([...this.open.keys()].map((id) => this.abort(id)));
  }
}
