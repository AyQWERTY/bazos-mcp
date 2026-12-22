import { describe, it, expect, afterEach, vi } from 'vitest';
import { generateUserAgent } from '../src/user-agent.js';

describe('generateUserAgent', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns a user agent string containing bazos', () => {
    const result = generateUserAgent();
    expect(result.userAgent).toContain('bazos');
    expect(result.userAgent).toContain('okhttp/4.8.1');
  });

  it('returns an 8-digit device ID', () => {
    const result = generateUserAgent();
    expect(result.deviceId).toMatch(/^\d{8}$/);
  });

  it('generates different UAs on subsequent calls', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    const a = generateUserAgent();
    random.mockReturnValue(0.999999);
    const b = generateUserAgent();

    expect(a).toEqual({
      userAgent: 'bazos/2.12.1 (cz.ackee.bazos; build:3580; android 10; model:SM-G991B) okhttp/4.8.1',
      deviceId: '00000000',
    });
    expect(b).toEqual({
      userAgent: 'bazos/2.12.1 (cz.ackee.bazos; build:3589; android 14; model:vivo X100) okhttp/4.8.1',
      deviceId: '99999999',
    });
  });

  it('contains android version', () => {
    const result = generateUserAgent();
    expect(result.userAgent).toMatch(/android \d{1,2}/);
  });

  it('contains a model name', () => {
    const result = generateUserAgent();
    expect(result.userAgent).toContain('model:');
  });
});
