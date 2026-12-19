// Generates schema.json from the core's template definition and validates
// every built-in template listed in index.json. Fails the build on any error.
import fs from 'node:fs';
import path from 'node:path';
import { buildCatalog, templateJsonSchema } from '@kynepix/core';

const root = path.resolve(import.meta.dirname, '..');
const schema = { title: 'Kynepix template', ...templateJsonSchema() };
fs.writeFileSync(path.join(root, 'schema.json'), JSON.stringify(schema, null, 2) + '\n');

const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
const files = index.templates.map((file) => ({ source: file, data: JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) }));
const catalog = buildCatalog(files);
for (const p of catalog.problems) {
  for (const e of p.errors) console.error(`${p.source}: ${e.path || '(file)'}: ${e.message}`);
}
console.log(`schema.json written; ${catalog.templates.length} valid template(s), ${catalog.problems.length} invalid`);
if (catalog.problems.length > 0) process.exit(1);
