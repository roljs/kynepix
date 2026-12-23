// Photos and music in the browser. A chosen file gets a path of its own,
// `web:/<key>/<name>`, and is copied into the browser's storage when the
// studio first reads it (design Decision 2).
import type { Fingerprint, Project } from '@kynepix/core';
import type { Db } from './db';

const HEAD_BYTES = 64 * 1024;
/** Unused files are kept this long, so another open tab can still be adding them to a project. */
const KEEP_UNUSED_MS = 24 * 3600_000;

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
const headHash = async (b: Blob) => hex(await crypto.subtle.digest('SHA-256', await b.slice(0, HEAD_BYTES).arrayBuffer()));

/** Same size and same beginning: the same file, as when the desktop app finds moved photos. */
const keyOf = (size: number, head: string) => `${size.toString(36)}-${head}`;

function parse(path: string): string {
  const m = /^web:\/([0-9a-z]+-[0-9a-f]{64})\//.exec(path);
  if (!m) throw new Error('this file was not chosen in the web app');
  return m[1]!;
}

export const keysOf = (p: Project): string[] => [...p.photos.map((x) => x.path), ...(p.music ? [p.music.path] : [])].map(parse);

export class WebFiles {
  /** Files chosen in this session that are not stored yet. */
  private readonly chosen = new Map<string, File>();
  private persistent: Promise<unknown> | undefined;

  constructor(private readonly db: Db) {}

  /** Gives chosen files their paths, in the same order. */
  async register(files: readonly File[]): Promise<string[]> {
    const out: string[] = [];
    for (const f of files) {
      const key = keyOf(f.size, await headHash(f));
      this.chosen.set(key, f);
      out.push(`web:/${key}/${f.name}`);
    }
    return out;
  }

  async read(path: string): Promise<Uint8Array> {
    const key = parse(path);
    const file = this.chosen.get(key);
    if (!file) return new Uint8Array(await (await this.stored(key)).blob.arrayBuffer());
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Asked once there is something to lose. The browser decides, or asks the user.
    this.persistent ??= navigator.storage.persist?.().catch(() => false);
    // Stored from memory: the original may change or go away before the browser has copied it.
    await this.db.put('files', { key, blob: new Blob([bytes]), modifiedMs: file.lastModified, addedAt: Date.now() });
    this.chosen.delete(key);
    return bytes;
  }

  async fingerprint(path: string): Promise<Fingerprint> {
    const key = parse(path);
    const file = this.chosen.get(key);
    const head = key.slice(key.indexOf('-') + 1);
    if (file) return { size: file.size, modifiedMs: Math.round(file.lastModified), headHash: head };
    const s = await this.stored(key);
    return { size: s.blob.size, modifiedMs: Math.round(s.modifiedMs), headHash: head };
  }

  async exists(paths: string[]): Promise<boolean[]> {
    const keys = await this.db.keys('files');
    return paths.map(parse).map((key) => this.chosen.has(key) || keys.has(key));
  }

  /** Finds missing files among newly chosen ones. */
  async find(files: readonly File[], wanted: ReadonlyArray<{ id: string; fingerprint: Fingerprint }>): Promise<Record<string, string>> {
    const sizes = new Set(wanted.map((w) => w.fingerprint.size));
    const found: Record<string, string> = {};
    for (const f of files) {
      if (!sizes.has(f.size)) continue;
      const head = await headHash(f);
      const matches = wanted.filter((w) => w.fingerprint.size === f.size && w.fingerprint.headHash === head);
      if (!matches.length) continue;
      const [path] = await this.register([f]);
      for (const m of matches) found[m.id] = path!;
    }
    return found;
  }

  /** Removes those of a deleted project's files that no other project uses. */
  async release(keys: Iterable<string>): Promise<void> {
    const used = await this.used();
    await this.db.delete(
      'files',
      [...keys].filter((k) => !used.has(k)),
    );
  }

  /** Removes files no project has used for a day. */
  async tidy(now = Date.now()): Promise<void> {
    const used = await this.used();
    const old: string[] = [];
    for (const k of await this.db.keys('files')) if (!used.has(k) && now - ((await this.db.get('files', k))?.addedAt ?? now) > KEEP_UNUSED_MS) old.push(k);
    await this.db.delete('files', old);
  }

  private async used(): Promise<Set<string>> {
    return new Set((await this.db.all('projects')).flatMap(keysOf));
  }

  private async stored(key: string) {
    const s = await this.db.get('files', key);
    if (!s) throw new Error('it is no longer in the browser’s storage');
    return s;
  }
}
