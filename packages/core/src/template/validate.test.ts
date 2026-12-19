import { describe, expect, it } from 'vitest';
import { validTemplate } from '../../test/fixtures/templates';
import { buildCatalog, templateAvailability, validateTemplate } from './validate';

describe('template validation', () => {
  it('accepts a valid template', () => {
    const r = validateTemplate(validTemplate());
    expect(r.ok).toBe(true);
  });

  // Scenario: Missing section rejected
  it('rejects a template without a camera choreography section, naming it', () => {
    const t: Record<string, unknown> = { ...validTemplate() };
    delete t.choreography;
    const r = validateTemplate(t);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.path)).toContain('choreography');
  });

  // Scenario: Invalid template is hidden (validation half)
  it('reports a negative hold duration with its field path', () => {
    const t = validTemplate();
    t.timing.minHold = -1;
    const r = validateTemplate(t);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.path)).toContain('timing.minHold');
  });

  // Scenario: Template contains only data
  it('rejects unknown fields, so templates cannot smuggle in code or engine objects', () => {
    const t = { ...validTemplate(), onFrame: 'function () { THREE.doSomething() }' };
    const r = validateTemplate(t);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.message).toMatch(/onFrame|unrecognized/i);
  });

  it('rejects inverted ranges', () => {
    const t = validTemplate();
    t.timing.move = { min: 3, max: 1 };
    const r = validateTemplate(t);
    expect(r.ok).toBe(false);
  });

  // Scenario: Newer major version refused
  it('refuses a template written for a newer major format version', () => {
    const r = validateTemplate({ ...validTemplate(), formatVersion: '2.0.0' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors[0]!.path).toBe('formatVersion');
      expect(r.errors[0]!.message).toMatch(/update the app/);
    }
  });

  it('loads a template written for an older minor version of the same major', () => {
    expect(validateTemplate({ ...validTemplate(), formatVersion: '1.0.0' }).ok).toBe(true);
  });
});

describe('template catalog', () => {
  // Scenario: Template list shown / Invalid template is hidden
  it('lists valid templates and hides invalid ones, keeping their errors', () => {
    const bad = validTemplate();
    bad.id = 'broken';
    bad.timing.minHold = -2;
    const catalog = buildCatalog([
      { source: 'good.json', data: validTemplate() },
      { source: 'broken.json', data: bad },
    ]);
    expect(catalog.templates.map((t) => t.id)).toEqual(['test-plane']);
    expect(catalog.problems).toHaveLength(1);
    expect(catalog.problems[0]!.source).toBe('broken.json');
    expect(catalog.problems[0]!.errors[0]!.path).toBe('timing.minHold');
  });

  it('rejects duplicate ids', () => {
    const catalog = buildCatalog([
      { source: 'a.json', data: validTemplate() },
      { source: 'b.json', data: validTemplate() },
    ]);
    expect(catalog.templates).toHaveLength(1);
    expect(catalog.problems[0]!.errors[0]!.message).toMatch(/duplicate/);
  });

  // Scenario: Photo count outside template range
  it('marks a template unavailable when the project has too few photos, with the reason', () => {
    const t = validTemplate();
    t.photoCount = { min: 10, max: 100 };
    expect(templateAvailability(t, 6)).toEqual({ available: false, reason: 'needs at least 10 photos' });
    expect(templateAvailability(t, 10)).toEqual({ available: true });
  });
});
