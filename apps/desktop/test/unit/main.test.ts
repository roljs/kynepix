import { mkdtempSync, promises as fs, existsSync, readdirSync, writeFileSync, mkdirSync, copyFileSync, renameSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '@kynepix/core';
import { ExportWriter } from '../../src/main/exportWriter';
import { FileAccess, fingerprint, photosInFolder, relink } from '../../src/main/files';
import { ProjectsStore } from '../../src/main/projectsStore';
import { generationBlocker, planAdditions } from '../../src/shared/importRules';

const FIXTURES = path.resolve(import.meta.dirname, '../fixtures/photos');
let tmp: string;
beforeEach(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), 'kynepix-test-'));
});
afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('photo import rules', () => {
  // Scenario: Choose a folder (filtering half)
  it('finds the photos in a folder and ignores other files', async () => {
    const { photos, ignored } = await photosInFolder(FIXTURES);
    expect(photos.map((p) => path.basename(p))).toContain('phone.heic');
    expect(photos.map((p) => path.basename(p))).toContain('square.png');
    expect(photos.some((p) => p.endsWith('notes.txt'))).toBe(false);
    expect(ignored).toBe(1);
  });

  // Scenario: Too many photos
  it('accepts only up to 100 photos and reports the rest', () => {
    const existing = Array.from({ length: 95 }, (_, i) => `/p/${i}.jpg`);
    const adding = Array.from({ length: 10 }, (_, i) => `/q/${i}.jpg`);
    const r = planAdditions(existing, adding);
    expect(r.accepted).toHaveLength(5);
    expect(r.overLimit).toBe(5);
  });

  it('skips unsupported formats and duplicates', () => {
    const r = planAdditions(['/a.jpg'], ['/a.jpg', '/b.gif', '/c.HEIC']);
    expect(r).toEqual({ accepted: ['/c.HEIC'], unsupported: ['/b.gif'], overLimit: 0, duplicates: ['/a.jpg'] });
  });

  // Scenario: Too few photos
  it('blocks generation below 5 photos with a reason', () => {
    expect(generationBlocker(4)).toMatch(/at least 5 photos/);
    expect(generationBlocker(5)).toBeNull();
  });
});

describe('file access', () => {
  it('reads only files the user chose', async () => {
    const access = new FileAccess();
    const file = path.join(FIXTURES, 'photo-01.jpg');
    await expect(access.read(file)).rejects.toThrow(/not chosen/);
    access.allow([file]);
    expect((await access.read(file)).byteLength).toBeGreaterThan(1000);
  });

  // Scenario: Photo folder moved
  it('finds moved photos in a new folder by fingerprint', async () => {
    const before = path.join(tmp, 'before');
    const after = path.join(tmp, 'after', 'nested');
    mkdirSync(before);
    const names = ['photo-01.jpg', 'photo-02.jpg', 'phone.heic'];
    for (const n of names) copyFileSync(path.join(FIXTURES, n), path.join(before, n));
    const wanted = await Promise.all(names.map(async (n, i) => ({ id: `id${i}`, fingerprint: await fingerprint(path.join(before, n)) })));
    mkdirSync(path.dirname(after), { recursive: true });
    renameSync(before, after);
    const found = await relink(path.join(tmp, 'after'), wanted);
    expect(Object.keys(found).sort()).toEqual(['id0', 'id1', 'id2']);
    expect(found.id2).toBe(path.join(after, 'phone.heic'));
  });
});

describe('projects store', () => {
  const project = (id = 'p1') => createProject({ id, name: 'Trip', now: 1, seed: 5, appVersion: '0.1.0' });

  it('saves, lists, loads, renames and duplicates projects', async () => {
    const store = new ProjectsStore(tmp);
    await store.save(project());
    await store.saveThumbnail('p1', new Uint8Array([0xff, 0xd8, 0xff]));
    expect(await store.list()).toMatchObject([{ id: 'p1', name: 'Trip', photoCount: 0 }]);
    expect((await store.list())[0]!.thumbnail).toMatch(/^data:image\/jpeg;base64,/);
    await store.rename('p1', 'Big trip', 2);
    await store.duplicate('p1', 'p2', 'Big trip copy', 3);
    const list = await store.list();
    expect(list.map((p) => p.name)).toEqual(['Big trip copy', 'Big trip']);
    expect((await store.load('p2')).roll.seed).toBe(5);
  });

  // Scenario: Delete a project
  it('deletes a project without touching its photos', async () => {
    const photo = path.join(tmp, 'photo.jpg');
    copyFileSync(path.join(FIXTURES, 'photo-01.jpg'), photo);
    const store = new ProjectsStore(path.join(tmp, 'projects'));
    await store.save({ ...project(), photos: [{ id: 'a', path: photo, fingerprint: await fingerprint(photo), width: 600, height: 400 }] });
    await store.delete('p1');
    expect(await store.list()).toEqual([]);
    expect(existsSync(photo)).toBe(true);
  });

  // Scenario: App closed after a change (an autosave and the close-time save overlap)
  it('keeps the last of several overlapping saves', async () => {
    const store = new ProjectsStore(tmp);
    const p = project();
    await Promise.all(
      (['720p', '1080p', '1440p', '4K'] as const).map((resolution, i) => store.save({ ...p, updatedAt: i, export: { ...p.export, resolution } })),
    );
    expect((await store.load('p1')).export.resolution).toBe('4K');
    expect(readdirSync(path.join(tmp, 'p1'))).toEqual(['project.json']);
  });

  // Scenario: App closed after a change
  it('is idle only when every save has finished', async () => {
    const store = new ProjectsStore(path.join(tmp, 'projects'));
    const p = createProject({ id: 'p1', name: 'A', now: 1, seed: 1, appVersion: '0' });
    void store.save(p);
    void store.save({ ...p, name: 'B' });
    await store.idle();
    expect(JSON.parse(await fs.readFile(path.join(tmp, 'projects/p1/project.json'), 'utf8'))).toMatchObject({ name: 'B' });
  });

  it('saves even when another program holds the file for a moment', async () => {
    const store = new ProjectsStore(tmp);
    const locked = () => Promise.reject(Object.assign(new Error('locked'), { code: 'EPERM' }));
    const rename = vi.spyOn(fs, 'rename').mockImplementationOnce(locked).mockImplementationOnce(locked);
    try {
      await store.save(project());
      expect(rename).toHaveBeenCalledTimes(3);
    } finally {
      rename.mockRestore();
    }
    expect(readdirSync(path.join(tmp, 'p1'))).toEqual(['project.json']);
  });

  it('writes atomically and refuses unsafe ids', async () => {
    const store = new ProjectsStore(tmp);
    await store.save(project());
    expect(readdirSync(path.join(tmp, 'p1'))).toEqual(['project.json']);
    await expect(store.load('../etc')).rejects.toThrow(/invalid project id/);
  });
});

describe('export writer', () => {
  const dest = () => path.join(tmp, 'video.mp4');

  it('writes to a temporary file and moves it into place when finished', async () => {
    const w = new ExportWriter();
    const id = await w.begin(dest());
    await w.write(id, 0, new Uint8Array([1, 2, 3, 4]));
    await w.write(id, 2, new Uint8Array([9])); // positional rewrite (MP4 headers are patched at the end)
    expect(existsSync(dest())).toBe(false);
    await w.finish(id);
    expect(Array.from(await fs.readFile(dest()))).toEqual([1, 2, 9, 4]);
    expect(readdirSync(tmp)).toEqual(['video.mp4']);
  });

  // Scenario: Cancel mid-export
  it('leaves no file behind when cancelled', async () => {
    const w = new ExportWriter();
    const id = await w.begin(dest());
    await w.write(id, 0, new Uint8Array(1000));
    await w.abort(id);
    expect(readdirSync(tmp)).toEqual([]);
  });

  // Scenario: Disk full
  it('reports a full disk and leaves no file behind', async () => {
    const w = new ExportWriter({
      open: async (p: Parameters<typeof fs.open>[0], flags?: Parameters<typeof fs.open>[1]) => {
        const h = await fs.open(p, flags);
        return Object.assign(Object.create(Object.getPrototypeOf(h)), h, {
          write: async () => {
            throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
          },
          close: () => h.close(),
        });
      },
      rename: fs.rename,
      rm: fs.rm,
    } as never);
    const id = await w.begin(dest());
    await expect(w.write(id, 0, new Uint8Array(10))).rejects.toMatchObject({ code: 'disk-full', message: expect.stringMatching(/disk is full/) });
    expect(readdirSync(tmp)).toEqual([]);
  });

  it('says so and leaves no partial file when the old video cannot be replaced', async () => {
    writeFileSync(dest(), 'old');
    const rename = async () => {
      throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' });
    };
    const w = new ExportWriter({ open: fs.open, rename, rm: fs.rm } as never);
    const id = await w.begin(dest());
    await w.write(id, 0, new Uint8Array([7]));
    await expect(w.finish(id)).rejects.toMatchObject({ code: 'destination-busy', message: expect.stringMatching(/video\.mp4 could not be replaced/) });
    expect(readdirSync(tmp)).toEqual(['video.mp4']);
    expect(await fs.readFile(dest(), 'utf8')).toBe('old');
  });

  it('replaces an existing file only when the export finishes', async () => {
    writeFileSync(dest(), 'old');
    const w = new ExportWriter();
    const id = await w.begin(dest());
    await w.write(id, 0, new Uint8Array([7]));
    expect(await fs.readFile(dest(), 'utf8')).toBe('old');
    await w.finish(id);
    expect(Array.from(await fs.readFile(dest()))).toEqual([7]);
  });
});
