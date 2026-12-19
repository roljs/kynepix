import { describe, expect, it } from 'vitest';
import { createProject, outputSize, parseProject, planInputsFor, rollStateOf, withRollState } from './model';
import { rerollMove } from '../plan/reroll';

const base = () => createProject({ id: 'abc', name: 'Summer', now: 1000, seed: 42, appVersion: '0.1.0' });

describe('project model', () => {
  it('creates a project with the spec defaults (1080p, 30 fps, 16:9)', () => {
    const p = base();
    expect(p.export).toEqual({ resolution: '1080p', frameRate: 30 });
    expect(p.aspect).toBe('16:9');
    expect(p.templateId).toBe('collage-plane');
  });

  // Scenario: Settings restored (model half: settings survive a save/load round trip)
  it('round-trips through JSON with its export settings', () => {
    const p = { ...base(), aspect: '9:16' as const, export: { resolution: '4K' as const, frameRate: 60 as const } };
    const r = parseProject(JSON.parse(JSON.stringify(p)));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.project.export).toEqual({ resolution: '4K', frameRate: 60 });
  });

  it('rejects corrupt projects and projects from newer app versions', () => {
    expect(parseProject({ format: 1 }).ok).toBe(false);
    const r = parseProject({ ...base(), format: 2 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/newer version/);
  });

  it('keeps move re-roll seeds through serialisation', () => {
    const p = withRollState(base(), rerollMove(rollStateOf(base()), 3, 99));
    const r = parseProject(JSON.parse(JSON.stringify(p)));
    expect(r.ok && rollStateOf(r.project).moveSeeds).toEqual({ 3: 99 });
    expect(planInputsFor(p, undefined).moveSeeds).toEqual({ 3: 99 });
  });

  it('computes output sizes from presets', () => {
    expect(outputSize('4K', '16:9')).toEqual({ width: 3840, height: 2160 });
    expect(outputSize('1080p', '1:1')).toEqual({ width: 1080, height: 1080 });
    expect(outputSize('1080p', '9:16')).toEqual({ width: 1080, height: 1920 });
    expect(outputSize('720p', '16:9')).toEqual({ width: 1280, height: 720 });
    expect(outputSize('1440p', '16:9')).toEqual({ width: 2560, height: 1440 });
  });
});
