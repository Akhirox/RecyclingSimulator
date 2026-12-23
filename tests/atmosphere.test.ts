import { describe, expect, it } from 'vitest';
import { ATMOSPHERE } from '../src/data/look';
import { newSample, sampleAtmosphere, WeatherMix } from '../src/render/atmosphere';

describe('time of day and weather', () => {
  it('lights the lamps at dusk, not at noon', () => {
    const w = new WeatherMix('clear');
    expect(sampleAtmosphere(750, w, newSample()).lamps).toBe(0);
    expect(sampleAtmosphere(1140, w, newSample()).lamps).toBe(1);
  });

  it('moves the sun from east to west and keeps values finite outside the day', () => {
    const w = new WeatherMix('clear');
    const az = [480, 600, 750, 930, 1140].map((t) => sampleAtmosphere(t, w, newSample()).sunAz);
    expect([...az].sort((a, b) => a - b)).toEqual(az);
    for (const t of [0, 300, 2000]) expect(Number.isFinite(sampleAtmosphere(t, w, newSample()).sunIntensity)).toBe(true);
  });

  it('fades from one weather to the next', () => {
    const w = new WeatherMix('clear');
    w.approach('rain', 0.5);
    expect(w.look.rain).toBeCloseTo(0.5);
    for (let i = 0; i < 20; i++) w.approach('rain', 0.5);
    expect(w.look.rain).toBeCloseTo(1);
    expect(ATMOSPHERE.weather.clear.rain).toBe(0);
  });
});
