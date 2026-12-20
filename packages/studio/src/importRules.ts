// Photo and music import rules (specs/photo-import, specs/music-sync).

export const MAX_PHOTOS = 100;
export const MIN_PHOTOS = 5;
export const PHOTO_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.heic', '.heif'] as const;
export const AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.aac', '.wav'] as const;

function extension(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot).toLowerCase();
}

export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function isPhotoPath(path: string): boolean {
  return (PHOTO_EXTENSIONS as readonly string[]).includes(extension(path));
}

export function isAudioPath(path: string): boolean {
  return (AUDIO_EXTENSIONS as readonly string[]).includes(extension(path));
}

export function isHeicPath(path: string): boolean {
  return ['.heic', '.heif'].includes(extension(path));
}

export interface Additions {
  /** Paths to add, in order. */
  accepted: string[];
  /** Paths skipped because their format is not supported. */
  unsupported: string[];
  /** How many supported photos did not fit under the limit. */
  overLimit: number;
  /** Paths already in the project. */
  duplicates: string[];
}

/** Which of `paths` can be added to a project that already holds `existing` photos. */
export function planAdditions(existing: readonly string[], paths: readonly string[]): Additions {
  const have = new Set(existing);
  const unsupported: string[] = [];
  const duplicates: string[] = [];
  const candidates: string[] = [];
  for (const p of paths) {
    if (!isPhotoPath(p)) unsupported.push(p);
    else if (have.has(p)) duplicates.push(p);
    else {
      have.add(p);
      candidates.push(p);
    }
  }
  const room = Math.max(0, MAX_PHOTOS - existing.length);
  return { accepted: candidates.slice(0, room), unsupported, overLimit: Math.max(0, candidates.length - room), duplicates };
}

/** Why a video cannot be generated yet, or null when it can. */
export function generationBlocker(photoCount: number): string | null {
  if (photoCount < MIN_PHOTOS) return `Add at least ${MIN_PHOTOS} photos to make a video (you have ${photoCount}).`;
  return null;
}
