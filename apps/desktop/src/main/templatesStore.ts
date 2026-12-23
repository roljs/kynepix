// Imported templates (specs/template-packages), each kept as its `.kxt` file
// in the app's data folder. The studio checks a template before it is kept
// and again whenever it is read; here only the names are guarded.
import { promises as fs, watch, type FSWatcher } from 'node:fs';
import path from 'node:path';

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Largest template file read: the format allows 50 MB, a little more for the archive itself. */
export const MAX_TEMPLATE_BYTES = 64 * 2 ** 20;

export class TemplatesStore {
  constructor(private readonly dir: string) {}

  private file(id: string): string {
    if (!ID.test(id)) throw new Error(`"${id}" is not a template id`);
    return path.join(this.dir, `${id}.kxt`);
  }

  async list(): Promise<Uint8Array[]> {
    const names = await fs.readdir(this.dir).catch(() => [] as string[]);
    const out: Uint8Array[] = [];
    for (const name of names.filter((n) => n.endsWith('.kxt') && ID.test(n.slice(0, -4))).sort()) out.push(new Uint8Array(await fs.readFile(path.join(this.dir, name))));
    return out;
  }

  /** Written to a temporary file first, so a template is never kept half written. */
  async save(id: string, bytes: Uint8Array) {
    if (bytes.length > MAX_TEMPLATE_BYTES) throw new Error('The template is too large');
    const target = this.file(id);
    await fs.mkdir(this.dir, { recursive: true });
    const temp = `${target}.${process.pid}.tmp`;
    await fs.writeFile(temp, bytes);
    await fs.rename(temp, target);
  }

  async remove(id: string) {
    await fs.rm(this.file(id), { force: true });
  }
}

/** Reads a file the user chose, refusing what cannot be a template. */
export async function readTemplateFile(file: string): Promise<{ name: string; bytes: Uint8Array }> {
  const { size } = await fs.stat(file);
  if (size > MAX_TEMPLATE_BYTES) throw new Error(`${path.basename(file)} is too large to be a template`);
  return { name: path.basename(file), bytes: new Uint8Array(await fs.readFile(file)) };
}

/** Folders and files of a template's folder that are never part of it. */
const SKIP = /(^|\/)(\.[^/]*|node_modules)(\/|$)/;

/** The files of a template's folder, by their path inside it, within the limits of a package. */
export async function folderFiles(root: string): Promise<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  let total = 0;
  const walk = async (rel: string) => {
    for (const entry of await fs.readdir(path.join(root, rel), { withFileTypes: true })) {
      const name = rel ? `${rel}/${entry.name}` : entry.name;
      if (SKIP.test(name)) continue;
      if (entry.isDirectory()) await walk(name);
      else if (entry.isFile()) {
        const bytes = await fs.readFile(path.join(root, name));
        total += bytes.length;
        if (Object.keys(out).length >= 2000 || total > MAX_TEMPLATE_BYTES) throw new Error('The folder holds more than a template may');
        out[name] = new Uint8Array(bytes);
      }
    }
  };
  await walk('');
  return out;
}

/** Watches a template's folder and reports its files when they change, a moment after the last change. */
export function watchFolder(root: string, onFiles: (files: Record<string, Uint8Array>) => void, onError: (message: string) => void): FSWatcher {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const read = () => void folderFiles(root).then(onFiles, (err: unknown) => onError(err instanceof Error ? err.message : String(err)));
  const watcher = watch(root, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(read, 150);
  });
  read();
  return watcher;
}
