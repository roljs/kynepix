// Makes the AI kit (specs/template-ai-kit): one Markdown document with
// everything a model needs to write a Kynepix template, from the guide, the
// API's types, the template schema and the examples, which are always the
// ones the tests check. Written under the folder given (the web app's dist):
//   kit/index.md, kit/llms.txt and kit/v1/index.md (the document), llms.txt (where it is).
import fs from 'node:fs';
import path from 'node:path';
import { checkPackage, packageFromFiles, TEMPLATE_API, templateJsonSchema, writeKxtText } from '@kynepix/core';

const here = path.resolve(import.meta.dirname, '..');
const out = path.resolve(process.argv[2] ?? 'dist');
/** Where the web app is published. */
export const KIT_URL = 'https://kynepix.web.app/kit/';
/** Longest the document may be, in words, to fit any capable model's context. */
const MOST_WORDS = 60_000;

function files(dir) {
  const result = {};
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const name = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(name);
      else result[name] = new Uint8Array(fs.readFileSync(path.join(dir, name)));
    }
  };
  walk('');
  return result;
}

const examplesDir = path.join(here, 'examples');
const examples = fs
  .readdirSync(examplesDir)
  .filter((d) => fs.statSync(path.join(examplesDir, d)).isDirectory())
  .map((d) => {
    const r = packageFromFiles(files(path.join(examplesDir, d)));
    const c = r.ok ? checkPackage(r.value) : r;
    if (!c.ok) throw new Error(`The example ${d} is not a valid template: ${JSON.stringify(c.errors)}`);
    return c.value;
  })
  // Without code first: the simplest.
  .sort((a, b) => Number(!!a.code) - Number(!!b.code) || a.template.id.localeCompare(b.template.id));

const builtins = JSON.parse(fs.readFileSync(path.join(here, '../templates/index.json'), 'utf8')).templates.map((f) => `\`${f.replace(/\.json$/, '')}\``);
const types = fs.readFileSync(path.join(here, 'index.d.ts'), 'utf8').trim();
const schema = JSON.stringify(templateJsonSchema());
const exampleText = examples
  .map((p) => {
    const what = p.code ? (p.template.sounds?.length ? 'With code, a simulation in `update`, settings and a sound.' : 'With code: a shader across the frame, with settings in groups.') : 'Without code: a built-in layout, tuned, with settings.';
    return `### ${p.template.name}\n\n${what}\n\n${writeKxtText(p, p.template.name).replace(/^# .*\n\n.*\n\n/, '')}`;
  })
  .join('\n');

const doc = fs
  .readFileSync(path.join(here, 'kit/guide.md'), 'utf8')
  .replaceAll('{{VERSION}}', TEMPLATE_API.split('.')[0])
  .replaceAll('{{URL}}', KIT_URL)
  .replaceAll('{{BUILTINS}}', builtins.join(', '))
  .replace('{{API_TYPES}}', types)
  .replace('{{SCHEMA}}', schema)
  .replace('{{EXAMPLES}}', exampleText);

const words = doc.split(/\s+/).length;
if (words > MOST_WORDS) throw new Error(`The kit has ${words} words; at most ${MOST_WORDS}`);

const write = (rel, text) => {
  fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
  fs.writeFileSync(path.join(out, rel), text);
};
write('kit/index.md', doc);
write('kit/llms.txt', doc);
write(`kit/v${TEMPLATE_API.split('.')[0]}/index.md`, doc);
write(
  'llms.txt',
  `# Kynepix\n\n> Kynepix makes videos from photos, in the browser and on the desktop. Its templates are single .kxt files that anyone can write.\n\n## Templates\n\n- [Kynepix template kit](${KIT_URL}): everything needed to write a template, in one document, for AI models and people.\n`,
);
console.log(`AI kit written to ${path.join(out, 'kit')}: ${words} words, ${examples.length} examples`);
