import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { validTemplate } from '../../test/fixtures/templates';
import { templateJsonSchema } from './schema';

describe('published template JSON Schema', () => {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  const validate = ajv.compile(templateJsonSchema());

  // Scenario: Template contains only data — valid JSON conforming to the published schema
  it('accepts a valid template after a JSON round trip', () => {
    const json = JSON.parse(JSON.stringify(validTemplate())) as unknown;
    expect(validate(json), JSON.stringify(validate.errors)).toBe(true);
  });

  it('rejects unknown properties', () => {
    expect(validate({ ...validTemplate(), script: 'alert(1)' })).toBe(false);
  });
});
