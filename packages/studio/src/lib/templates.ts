// The built-in template catalog (specs/template-definition: Built-in template catalog).
import { buildCatalog } from '@kynepix/core';
import assemblyPoint from '@kynepix/templates/assembly-point.json';
import collagePlane from '@kynepix/templates/collage-plane.json';
import endlessStairs from '@kynepix/templates/endless-stairs.json';
import flock from '@kynepix/templates/flock.json';
import infiniteZoom from '@kynepix/templates/infinite-zoom.json';
import kineticMosaic from '@kynepix/templates/kinetic-mosaic.json';
import mobile from '@kynepix/templates/mobile.json';
import pointCloud from '@kynepix/templates/point-cloud.json';
import shapeshifter from '@kynepix/templates/shapeshifter.json';

export const catalog = buildCatalog([
  { source: 'collage-plane.json', data: collagePlane },
  { source: 'kinetic-mosaic.json', data: kineticMosaic },
  { source: 'assembly-point.json', data: assemblyPoint },
  { source: 'mobile.json', data: mobile },
  { source: 'endless-stairs.json', data: endlessStairs },
  { source: 'infinite-zoom.json', data: infiniteZoom },
  { source: 'flock.json', data: flock },
  { source: 'shapeshifter.json', data: shapeshifter },
  { source: 'point-cloud.json', data: pointCloud },
]);
for (const p of catalog.problems) console.error(`Template ${p.source} is invalid and hidden:`, p.errors.map((e) => `${e.path}: ${e.message}`).join('; '));

export const templateById = (id: string) => catalog.templates.find((t) => t.id === id);
