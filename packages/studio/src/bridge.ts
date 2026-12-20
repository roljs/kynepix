// What the studio needs from the app it runs in: the desktop app's main
// process, or the browser.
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

/** What differs between the places the studio runs in. */
export interface Host {
  kind: 'desktop' | 'web';
  /** Folders can be chosen, not only files. */
  folders: boolean;
  /** A phone: draw lighter and keep smaller images (specs/scene-rendering: Lighter drawing on phones). */
  smallDevice: boolean;
}

/** What became of an exported video, for the user. */
export interface SavedVideo {
  text: string;
  /** Label of the button that calls `reveal`, if there is anything more to do with it. */
  action: string | null;
}

export interface KynepixBridge {
  host: Host;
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
    /** Describes a finished export. */
    saved(path: string): SavedVideo;
    reveal(path: string): Promise<void>;
  };
  /** Templates imported from files (specs/template-packages). Each is kept as its `.kxt` file. */
  templates: {
    list(): Promise<Uint8Array[]>;
    save(id: string, kxt: Uint8Array): Promise<void>;
    remove(id: string): Promise<void>;
    /** Asks for a template file (.kxt, or its text form); null when the user cancels. */
    pick(): Promise<{ name: string; bytes: Uint8Array } | null>;
    /** Saves a template file where the user chooses; false when the user cancels. */
    saveAs(fileName: string, bytes: Uint8Array): Promise<boolean>;
    /**
     * Development mode, where the app can watch a folder (the desktop app): asks for a template's folder,
     * then calls back with its files now and whenever they change. Resolves with the folder, or null when cancelled.
     */
    develop?(onFiles: (files: Record<string, Uint8Array>) => void): Promise<string | null>;
    /** Stops watching the folder of development mode. */
    stopDeveloping?(): Promise<void>;
  };
  /** Registers the handler the app runs before the window closes or the page is hidden (flushes autosave). */
  onBeforeClose(handler: () => Promise<void>): void;
}
