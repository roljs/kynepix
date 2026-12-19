// The built-in template catalog (specs/template-definition: Built-in template catalog).
import { buildCatalog } from '@kynepix/core';
import collagePlane from '@kynepix/templates/collage-plane.json';

export const catalog = buildCatalog([{ source: 'collage-plane.json', data: collagePlane }]);
for (const p of catalog.problems) console.error(`Template ${p.source} is invalid and hidden:`, p.errors.map((e) => `${e.path}: ${e.message}`).join('; '));

export const templateById = (id: string) => catalog.templates.find((t) => t.id === id);
