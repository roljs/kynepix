import { CORE_VERSION } from '@kynepix/core';

/** Identifies the renderer adapter and the core version it was built against. */
export const RENDERER_INFO = { name: 'three', coreVersion: CORE_VERSION } as const;

export * from './KynepixRenderer';
export * from './FeaturedPhotos';
export * from './PreviewPlayer';
export * from './TemplateSounds';
export { LIMITS as TEMPLATE_LIMITS, TemplateFailure } from './sandbox/SceneSandbox';
export * from './export/presets';
export * from './export/VideoExporter';
