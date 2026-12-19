import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateTemplate } from '../src/template/validate';

describe('docs/template-format.md', () => {
  it('has an annotated example that is a valid template', () => {
    const md = readFileSync(new URL('../../../docs/template-format.md', import.meta.url), 'utf8');
    const block = /```json\n([\s\S]*?)\n```/.exec(md);
    expect(block).not.toBeNull();
    const result = validateTemplate(JSON.parse(block![1]!));
    expect(result.ok, JSON.stringify(result)).toBe(true);
  });
});
