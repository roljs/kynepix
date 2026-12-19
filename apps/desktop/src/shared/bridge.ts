// The typed bridge between the UI (renderer) and the main process.
import type { Fingerprint, Project } from '@kynepix/core';

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  photoCount: number;
  thumbnail?: string;
}

export interface FolderPick {
  folder: string;
  photos: string[];
  ignored: number;
}

export interface RelinkResult {
  folder: string;
  /** Photo or music id -> new path. */
  found: Record<string, string>;
}

export interface KynepixBridge {
  platform: string;
  appVersion(): Promise<string>;
  pickPhotos(): Promise<string[]>;
  pickPhotoFolder(): Promise<FolderPick | null>;
  pickMusic(): Promise<string | null>;
  readFile(path: string): Promise<Uint8Array>;
  fingerprint(path: string): Promise<Fingerprint>;
  exists(paths: string[]): Promise<boolean[]>;
  relink(wanted: Array<{ id: string; fingerprint: Fingerprint }>): Promise<RelinkResult | null>;
  projects: {
    list(): Promise<ProjectSummary[]>;
    load(id: string): Promise<Project>;
    save(project: Project): Promise<void>;
    saveThumbnail(id: string, jpeg: Uint8Array): Promise<void>;
    rename(id: string, name: string): Promise<Project>;
    duplicate(id: string): Promise<Project>;
    remove(id: string): Promise<void>;
  };
  export: {
    /** Asks where to save; null when the user cancels (including declining to replace a file). */
    chooseDestination(defaultName: string, folder?: string): Promise<string | null>;
    begin(destination: string): Promise<number>;
    write(id: number, position: number, data: Uint8Array): Promise<void>;
    finish(id: number): Promise<string>;
    abort(id: number): Promise<void>;
    reveal(path: string): Promise<void>;
  };
  /** Registers the handler the app runs before the window closes (flushes autosave). */
  onBeforeClose(handler: () => Promise<void>): void;
}
