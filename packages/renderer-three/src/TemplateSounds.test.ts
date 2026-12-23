import { describe, expect, it } from 'vitest';
import { mixSounds, SOUND_CEILING, type TemplateSounds } from './TemplateSounds';

/** Just what mixing uses of an AudioBuffer. */
function buffer(samples: number[], sampleRate: number, channels = 1): AudioBuffer {
  const data = Array.from({ length: channels }, () => Float32Array.from(samples));
  return { sampleRate, length: samples.length, numberOfChannels: channels, duration: samples.length / sampleRate, getChannelData: (c: number) => data[c]! } as unknown as AudioBuffer;
}

const click = buffer([1, 1, 1, 1], 10);
const sounds = (over: Partial<TemplateSounds> = {}): TemplateSounds => ({ events: [{ t: 0.5, file: 'assets/click.wav', gain: 0.5 }], sounds: new Map([['assets/click.wav', click]]), volume: 1, ...over });

describe('template sounds in the soundtrack', () => {
  it('adds each sound at its time, at its gain', () => {
    const out = mixSounds(buffer(new Array(10).fill(0), 10), 0, sounds());
    expect([...out.getChannelData(0)]).toEqual([0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0]);
  });

  it('carries a sound on into the next piece of the soundtrack', () => {
    const out = mixSounds(buffer(new Array(4).fill(0), 10), 0.7, sounds());
    expect([...out.getChannelData(0)].map((x) => +x.toFixed(3))).toEqual([0.5, 0.5, 0, 0]);
  });

  it('keeps under the music, follows the fades, and is silent when turned off', () => {
    const loud = mixSounds(buffer(new Array(10).fill(0), 10), 0, sounds({ events: [{ t: 0, file: 'assets/click.wav', gain: 1 }] }));
    expect(loud.getChannelData(0)[0]).toBeCloseTo(SOUND_CEILING, 6);
    const faded = mixSounds(buffer(new Array(10).fill(0), 10), 0, sounds({ fade: () => 0.5 }));
    expect(faded.getChannelData(0)[5]).toBe(0.25);
    const off = mixSounds(buffer(new Array(10).fill(0), 10), 0, sounds({ volume: 0 }));
    expect([...off.getChannelData(0)].every((x) => x === 0)).toBe(true);
  });

  it('plays a sound recorded at another rate at its own speed', () => {
    const slow = buffer([0, 1, 2, 3], 5);
    const out = mixSounds(buffer(new Array(8).fill(0), 10), 0, { events: [{ t: 0, file: 's', gain: 0.5 }], sounds: new Map([['s', slow]]), volume: 1 });
    expect([...out.getChannelData(0)].slice(0, 6)).toEqual([0, 0.25, 0.5, 0.75, 1, 1.25]);
  });
});
