// Template validation and the built-in catalog (specs/template-definition).
import { settingProblems } from './settings';
import { TEMPLATE_FORMAT_VERSION, templateSchema, type Template } from './schema';

export interface TemplateError {
  /** Dotted path of the offending field, e.g. "timing.minHold"; empty for the whole file. */
  path: string;
  message: string;
}

export type ValidationResult = { ok: true; template: Template } | { ok: false; errors: TemplateError[] };

const SUPPORTED_MAJOR = Number(TEMPLATE_FORMAT_VERSION.split('.')[0]);

function majorOf(version: unknown): number | undefined {
  if (typeof version !== 'string') return undefined;
  const m = /^(\d+)\.\d+\.\d+$/.exec(version);
  return m ? Number(m[1]) : undefined;
}

/**
 * Brings a template written for an older supported format version up to the
 * current one. Version 1 is the first format, so there is nothing to migrate
 * yet; later format versions add their steps here.
 */
function migrate(data: Record<string, unknown>): Record<string, unknown> {
  return data;
}

/** Validates parsed template JSON, reporting every problem with its field path. */
export function validateTemplate(data: unknown): ValidationResult {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { ok: false, errors: [{ path: '', message: 'template must be a JSON object' }] };
  }
  const record = data as Record<string, unknown>;
  const major = majorOf(record.formatVersion);
  if (major !== undefined && major > SUPPORTED_MAJOR) {
    return {
      ok: false,
      errors: [
        {
          path: 'formatVersion',
          message: `template needs format version ${String(record.formatVersion)}, but this app supports up to ${SUPPORTED_MAJOR}.x: update the app to use it`,
        },
      ],
    };
  }
  const parsed = templateSchema.safeParse(migrate(record));
  if (parsed.success) {
    const problems = settingProblems(parsed.data);
    return problems.length ? { ok: false, errors: problems.map((message) => ({ path: 'settings', message })) } : { ok: true, template: parsed.data };
  }
  return {
    ok: false,
    errors: parsed.error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), message: issue.message })),
  };
}

export interface CatalogProblem {
  /** Where the template came from (file name or id). */
  source: string;
  errors: TemplateError[];
}

export interface Catalog {
  /** Valid templates, in the order given. */
  templates: Template[];
  /** Templates that failed validation; they are not offered to the user. */
  problems: CatalogProblem[];
}

/** Builds the catalog from raw template files, keeping only valid templates with unique ids. */
export function buildCatalog(files: { source: string; data: unknown }[]): Catalog {
  const templates: Template[] = [];
  const problems: CatalogProblem[] = [];
  const seen = new Set<string>();
  for (const { source, data } of files) {
    const result = validateTemplate(data);
    if (!result.ok) {
      problems.push({ source, errors: result.errors });
    } else if (seen.has(result.template.id)) {
      problems.push({ source, errors: [{ path: 'id', message: `duplicate template id "${result.template.id}"` }] });
    } else {
      seen.add(result.template.id);
      templates.push(result.template);
    }
  }
  return { templates, problems };
}

export type Availability = { available: true } | { available: false; reason: string };

/** Whether a template can be used with a project of the given photo count, and why not. */
export function templateAvailability(template: Template, photoCount: number): Availability {
  const { min, max } = template.photoCount;
  if (photoCount < min) return { available: false, reason: `needs at least ${min} photos` };
  if (photoCount > max) return { available: false, reason: `supports at most ${max} photos` };
  return { available: true };
}
