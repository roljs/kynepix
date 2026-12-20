#!/usr/bin/env node
// kxt: packs, checks and converts Kynepix templates (specs/template-packages).
//   kxt pack <folder> [out.kxt]        a folder into a .kxt file, after checking it
//   kxt check <folder | file>          everything that can be checked without running the code
//   kxt text <folder | file> [out.md]  the text form (.kxt.md) that AI models write
//   kxt unpack <file> <folder>         a .kxt or .kxt.md file into a folder
// To see a template move, open its folder in Kynepix's development mode.
import fs from 'node:fs';
import path from 'node:path';
import { checkPackage, filesOf, packageFromFiles, readKxt, readKxtText, writeKxt, writeKxtText } from '@kynepix/core';

const SKIP = /(^|\/)(\.[^/]*|node_modules)(\/|$)/;

function folderFiles(root) {
  const out = {};
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const name = rel ? `${rel}/${e.name}` : e.name;
      if (SKIP.test(name)) continue;
      if (e.isDirectory()) walk(name);
      else if (e.isFile()) out[name] = new Uint8Array(fs.readFileSync(path.join(root, name)));
    }
  };
  walk('');
  return out;
}

function read(source) {
  if (fs.statSync(source).isDirectory()) return packageFromFiles(folderFiles(source));
  const bytes = new Uint8Array(fs.readFileSync(source));
  return /\.(md|txt)$/i.test(source) || bytes[0] !== 0x50 ? readKxtText(new TextDecoder().decode(bytes)) : readKxt(bytes);
}

function checked(source) {
  const r = read(source);
  const c = r.ok ? checkPackage(r.value) : r;
  if (!c.ok) {
    console.error(`${source} is not a usable template:`);
    for (const e of c.errors) console.error(`  ${e.path || '(file)'}: ${e.message}`);
    process.exit(1);
  }
  return c.value;
}

const [command, source, target] = process.argv.slice(2);
if (!command || !source) {
  console.log('Usage: kxt pack <folder> [out.kxt] | check <folder|file> | text <folder|file> [out.kxt.md] | unpack <file> <folder>');
  process.exit(command ? 1 : 0);
}

if (command === 'check') {
  const pkg = checked(source);
  console.log(`${pkg.template.name} ${pkg.template.version}: fine${pkg.code ? ' (its code is checked further when it runs in Kynepix)' : ''}`);
} else if (command === 'pack') {
  const pkg = checked(source);
  const out = target ?? `${pkg.template.id}.kxt`;
  fs.writeFileSync(out, writeKxt(pkg));
  console.log(`Wrote ${out}`);
} else if (command === 'text') {
  const pkg = checked(source);
  const out = target ?? `${pkg.template.id}.kxt.md`;
  fs.writeFileSync(out, writeKxtText(pkg, pkg.template.name));
  console.log(`Wrote ${out}`);
} else if (command === 'unpack') {
  if (!target) throw new Error('kxt unpack <file> <folder>');
  const r = read(source);
  if (!r.ok) {
    for (const e of r.errors) console.error(`  ${e.path || '(file)'}: ${e.message}`);
    process.exit(1);
  }
  for (const [name, bytes] of Object.entries(filesOf(r.value))) {
    fs.mkdirSync(path.dirname(path.join(target, name)), { recursive: true });
    fs.writeFileSync(path.join(target, name), bytes);
  }
  console.log(`Unpacked into ${target}`);
} else {
  console.error(`Unknown command "${command}"`);
  process.exit(1);
}
