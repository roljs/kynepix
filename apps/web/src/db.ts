// The browser's private storage (specs/project-storage: Photos kept by the web app).
import type { Project } from '@kynepix/core';

export interface StoredFile {
  key: string;
  blob: Blob;
  /** When the original was changed, in ms: the browser forgets it for stored files. */
  modifiedMs: number;
  addedAt: number;
}

interface Stores {
  projects: Project;
  thumbnails: Uint8Array;
  files: StoredFile;
  /** Imported templates, by id: each as its .kxt file. */
  templates: Uint8Array;
}
type StoreName = keyof Stores;

const done = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('storage failed'));
  });

const FULL = 'The browser has no more space for Kynepix. Delete a project you no longer need, or free some space on this device.';

export class Db {
  private constructor(private readonly db: IDBDatabase) {}

  static async open(): Promise<Db> {
    const req = indexedDB.open('kynepix', 2);
    req.onupgradeneeded = () => {
      const has = (name: string) => req.result.objectStoreNames.contains(name);
      if (!has('projects')) req.result.createObjectStore('projects', { keyPath: 'id' });
      if (!has('thumbnails')) req.result.createObjectStore('thumbnails');
      if (!has('files')) req.result.createObjectStore('files', { keyPath: 'key' });
      // Version 2: imported templates.
      if (!has('templates')) req.result.createObjectStore('templates');
    };
    const db = await done(req);
    // A newer version of the app in another tab may need to change the storage.
    db.onversionchange = () => db.close();
    return new Db(db);
  }

  get<S extends StoreName>(store: S, key: string): Promise<Stores[S] | undefined> {
    return done(this.db.transaction(store).objectStore(store).get(key) as IDBRequest<Stores[S] | undefined>);
  }

  all<S extends StoreName>(store: S): Promise<Stores[S][]> {
    return done(this.db.transaction(store).objectStore(store).getAll() as IDBRequest<Stores[S][]>);
  }

  async keys(store: StoreName): Promise<Set<string>> {
    return new Set((await done(this.db.transaction(store).objectStore(store).getAllKeys())) as string[]);
  }

  /** Starts writing at once, so a save begun as the page closes still happens. Resolves when it is safely stored. */
  put<S extends StoreName>(store: S, value: Stores[S], key?: string): Promise<void> {
    return this.change(store, (s) => void s.put(value, key));
  }

  delete(store: StoreName, keys: Iterable<string>): Promise<void> {
    return this.change(store, (s) => {
      for (const k of keys) s.delete(k);
    });
  }

  private change(store: StoreName, fn: (s: IDBObjectStore) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(store, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error?.name === 'QuotaExceededError' ? new Error(FULL) : (tx.error ?? new Error('storage failed')));
      fn(tx.objectStore(store));
    });
  }
}
