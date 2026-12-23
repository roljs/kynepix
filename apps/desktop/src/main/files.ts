// File access for the UI. The renderer can only read files the user chose
// (or that belong to a project they opened): paths are allow-listed here.
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Fingerprint } from '@kynepix/core';
import { isPhotoPath } from '@kynepix/studio/importRules';

export const HEAD_BYTES = 64 * 1024;

export class FileAccess {
  private readonly allowed = new Set<string>();

  allow(paths: Iterable<string>) {
    for (const p of paths) this.allowed.add(path.resolve(p));
  }

  isAllowed(p: string): boolean {
    return this.allowed.has(path.resolve(p));
  }

  async read(p: string): Promise<Uint8Array> {
    if (!this.isAllowed(p)) throw new Error(`Kynepix may not read ${p}: it was not chosen by the user`);
    return new Uint8Array(await fs.readFile(p));
  }
}

export async function fingerprint(p: string): Promise<Fingerprint> {
  const handle = await fs.open(p, 'r');
  try {
    const stat = await handle.stat();
    const buf = Buffer.alloc(Math.min(HEAD_BYTES, stat.size));
    await handle.read(buf, 0, buf.length, 0);
    return { size: stat.size, modifiedMs: Math.round(stat.mtimeMs), headHash: createHash('sha256').update(buf).digest('hex') };
  } finally {
    await handle.close();
  }
}

/** Photos directly inside a folder (not in sub-folders), sorted by name, plus how many other files were ignored. */
export async function photosInFolder(folder: string): Promise<{ photos: string[]; ignored: number }> {
  const entries = await fs.readdir(folder, { withFileTypes: true });
  const files = entries.filter((e) => e.isFile()).map((e) => path.join(folder, e.name));
  const photos = files.filter(isPhotoPath).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return { photos, ignored: files.length - photos.length };
}

export async function existing(paths: string[]): Promise<boolean[]> {
  return Promise.all(
    paths.map((p) =>
      fs.access(p).then(
        () => true,
        () => false,
      ),
    ),
  );
}

/**
 * Finds moved files in `folder` (and its sub-folders, two levels deep) by
 * fingerprint. Returns the new path for each id that was found.
 */
export async function relink(folder: string, wanted: Array<{ id: string; fingerprint: Fingerprint }>, depth = 2): Promise<Record<string, string>> {
  const bySize = new Map<number, Array<{ id: string; fingerprint: Fingerprint }>>();
  for (const w of wanted) bySize.set(w.fingerprint.size, [...(bySize.get(w.fingerprint.size) ?? []), w]);
  const found: Record<string, string> = {};
  const walk = async (dir: string, level: number) => {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory() && level < depth) await walk(full, level + 1);
      else if (e.isFile()) {
        const stat = await fs.stat(full);
        const candidates = bySize.get(stat.size)?.filter((w) => !(w.id in found));
        if (!candidates?.length) continue;
        const fp = await fingerprint(full);
        const match = candidates.find((w) => w.fingerprint.headHash === fp.headHash);
        if (match) found[match.id] = full;
      }
    }
  };
  await walk(folder, 0);
  return found;
}
