// The text form of a package (specs/template-ai-kit: Text form of a
// template): one Markdown text in which each file of the package is a fenced
// block whose info string names it, such as ```json file=manifest.json.
// An AI model in a chat can write it out in full, where it often cannot make
// a ZIP file. Text outside the blocks is ignored.
import { strFromU8, strToU8 } from 'fflate';
import { filesOf, packageFromFiles, type CheckedPackage, type KxtPackage, type KxtResult } from './kxt';

const BINARY = /\.(png|jpe?g|webp|gif|avif|mp4|webm|wav|mp3|m4a|aac|ogg|flac|glb|bin|ktx2|woff2?|ttf|otf)$/i;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/\s+/g, '').replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]*$/.test(clean) || clean.length % 4 === 1) throw new Error('is not base64');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let o = 0;
  for (const c of clean) {
    value = (value << 6) | ALPHABET.indexOf(c);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (value >> bits) & 0xff;
    }
  }
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    s += ALPHABET[n >> 18]! + ALPHABET[(n >> 12) & 63]! + (i + 1 < bytes.length ? ALPHABET[(n >> 6) & 63]! : '=') + (i + 2 < bytes.length ? ALPHABET[n & 63]! : '=');
  }
  return (s.match(/.{1,76}/g) ?? []).join('\n');
}

/** The files in a text form: each fenced block with `file=<path>` in its info string. */
export function filesFromText(text: string): KxtResult<Record<string, Uint8Array>> {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const files: Record<string, Uint8Array> = {};
  for (let i = 0; i < lines.length; i++) {
    const open = /^ {0,3}(`{3,}|~{3,})\s*([^`]*)$/.exec(lines[i]!);
    if (!open) continue;
    const [, fence, info] = open as unknown as [string, string, string];
    let end = i + 1;
    while (end < lines.length && !new RegExp(`^ {0,3}${fence[0] === '`' ? '`' : '~'}{${fence.length},}\\s*$`).test(lines[end]!)) end++;
    const body = lines.slice(i + 1, end).join('\n');
    const path = /(?:^|\s)file=("?)([^\s"]+)\1/.exec(info)?.[2];
    if (path) {
      if (files[path]) return { ok: false, errors: [{ path, message: 'appears twice' }] };
      try {
        files[path] = /^base64\b/.test(info.trim()) ? fromBase64(body) : strToU8(body.endsWith('\n') ? body : `${body}\n`);
      } catch {
        return { ok: false, errors: [{ path, message: 'is marked base64 but is not' }] };
      }
    }
    i = end;
  }
  if (Object.keys(files).length === 0) return { ok: false, errors: [{ path: '', message: 'has no files: each file is a fenced block such as ```json file=manifest.json' }] };
  return { ok: true, value: files };
}

/** Reads a package from its text form. */
export function readKxtText(text: string): KxtResult<KxtPackage> {
  const files = filesFromText(text);
  return files.ok ? packageFromFiles(files.value) : files;
}

/** Writes a package as text: a short heading, then a fenced block per file. Binary files are base64. */
export function writeKxtText(pkg: KxtPackage | CheckedPackage, name = 'Kynepix template'): string {
  const files = filesOf(pkg);
  const blocks = Object.keys(files)
    .sort((a, b) => order(a) - order(b) || a.localeCompare(b))
    .map((path) => {
      const binary = BINARY.test(path);
      const body = binary ? toBase64(files[path]!) : strFromU8(files[path]!).replace(/\n$/, '');
      const longest = Math.max(2, ...(body.match(/`+/g) ?? []).map((r) => r.length));
      const fence = '`'.repeat(longest + 1);
      const lang = binary ? 'base64' : path.endsWith('.json') ? 'json' : path.endsWith('.js') ? 'js' : path.endsWith('.md') ? 'md' : 'text';
      return `${fence}${lang} file=${path}\n${body}\n${fence}`;
    });
  return `# ${name}\n\nA Kynepix template in text form (.kxt.md). Import it in Kynepix, or paste it into the import dialog.\n\n${blocks.join('\n\n')}\n`;
}

const order = (path: string) => ['manifest.json', 'template.json', 'code/template.js'].indexOf(path) + 1 || 9;
