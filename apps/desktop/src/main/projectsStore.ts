// Projects on disk (specs/project-storage, design Decision 11): one folder per
// project under the app's data directory, holding project.json and a
// thumbnail. Writes are atomic (temporary file, then rename).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseProject, type Project } from '@kynepix/core';

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  photoCount: number;
  /** data: URL of the thumbnail, if there is one. */
  thumbnail?: string;
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

let tmpCounter = 0;

/** Renames over an existing file. On Windows a virus scanner or the search index may hold it for a moment, so this tries again for about a second. */
async function replace(from: string, to: string) {
  for (let wait = 10; ; wait *= 2) {
    try {
      return await fs.rename(from, to);
    } catch (err) {
      if (wait > 640 || !['EPERM', 'EACCES', 'EBUSY'].includes((err as NodeJS.ErrnoException).code ?? '')) throw err;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

async function writeAtomic(file: string, data: string | Uint8Array) {
  // A unique temporary name per write, so overlapping writes never share one.
  const tmp = `${file}.${process.pid}.${++tmpCounter}.tmp`;
  try {
    await fs.writeFile(tmp, data);
    await replace(tmp, file);
  } catch (err) {
    await fs.rm(tmp, { force: true });
    throw err;
  }
}

export class ProjectsStore {
  /** Pending writes per project: each project's writes run one after another, in call order. */
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(private readonly root: string) {}

  private serial<T>(id: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(id) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(task);
    this.queues.set(id, next);
    void next.finally(() => {
      if (this.queues.get(id) === next) this.queues.delete(id);
    }).catch(() => undefined);
    return next;
  }

  /** Resolves when every write asked for so far has finished. */
  async idle(): Promise<void> {
    await Promise.allSettled(this.queues.values());
  }

  private dir(id: string): string {
    if (!SAFE_ID.test(id)) throw new Error(`invalid project id ${JSON.stringify(id)}`);
    return path.join(this.root, id);
  }

  async list(): Promise<ProjectSummary[]> {
    await fs.mkdir(this.root, { recursive: true });
    const entries = await fs.readdir(this.root, { withFileTypes: true });
    const out: ProjectSummary[] = [];
    for (const e of entries) {
      if (!e.isDirectory() || !SAFE_ID.test(e.name)) continue;
      const project = await this.load(e.name).catch(() => undefined);
      if (!project) continue;
      const thumb = await fs.readFile(path.join(this.dir(e.name), 'thumbnail.jpg')).catch(() => undefined);
      out.push({
        id: project.id,
        name: project.name,
        updatedAt: project.updatedAt,
        photoCount: project.photos.length,
        thumbnail: thumb ? `data:image/jpeg;base64,${thumb.toString('base64')}` : undefined,
      });
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async load(id: string): Promise<Project> {
    const raw = JSON.parse(await fs.readFile(path.join(this.dir(id), 'project.json'), 'utf8')) as unknown;
    const r = parseProject(raw);
    if (!r.ok) throw new Error(`project ${id} cannot be opened: ${r.error}`);
    return r.project;
  }

  async save(project: Project): Promise<void> {
    const r = parseProject(project);
    if (!r.ok) throw new Error(`refusing to save an invalid project: ${r.error}`);
    const dir = this.dir(project.id);
    const json = JSON.stringify(project, null, 1);
    await this.serial(project.id, async () => {
      await fs.mkdir(dir, { recursive: true });
      await writeAtomic(path.join(dir, 'project.json'), json);
    });
  }

  async saveThumbnail(id: string, jpeg: Uint8Array): Promise<void> {
    const dir = this.dir(id);
    await this.serial(`${id}/thumbnail`, async () => {
      await fs.mkdir(dir, { recursive: true });
      await writeAtomic(path.join(dir, 'thumbnail.jpg'), jpeg);
    });
  }

  async rename(id: string, name: string, now: number): Promise<Project> {
    const p = await this.load(id);
    const renamed = { ...p, name, updatedAt: now };
    await this.save(renamed);
    return renamed;
  }

  async duplicate(id: string, newId: string, newName: string, now: number): Promise<Project> {
    const p = await this.load(id);
    const copy = { ...p, id: newId, name: newName, createdAt: now, updatedAt: now };
    await this.save(copy);
    const thumb = await fs.readFile(path.join(this.dir(id), 'thumbnail.jpg')).catch(() => undefined);
    if (thumb) await this.saveThumbnail(newId, thumb);
    return copy;
  }

  /** Deletes the project's own folder only; its photos and music stay where they are. */
  async delete(id: string): Promise<void> {
    const dir = this.dir(id);
    await this.serial(id, () => fs.rm(dir, { recursive: true, force: true }));
  }
}
