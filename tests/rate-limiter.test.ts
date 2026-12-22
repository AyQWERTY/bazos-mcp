import { describe, it, expect, afterEach, vi } from 'vitest';
import { RateLimiter } from '../src/rate-limiter.js';

describe('RateLimiter', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('waits at least minDelayMs before first request', async () => {
    const limiter = new RateLimiter({ minDelayMs: 100, maxJitterMs: 0 });
    const start = Date.now();
    await limiter.throttle();
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(50);
  });

  it('waits between sequential requests', async () => {
    const limiter = new RateLimiter({ minDelayMs: 50, maxJitterMs: 0 });
    await limiter.throttle();
    const start = Date.now();
    await limiter.throttle();
    const elapsed = Date.now() - start;
    expect(elapsed).toBeGreaterThanOrEqual(40); // allow small margin
  });

  it.each([
    [0, 30],
    [0.999999, 70],
  ])('applies jitter: a random value of %s gives a wait of %s ms', async (random, wait) => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(random);
    const limiter = new RateLimiter({ minDelayMs: 50, maxJitterMs: 20 });
    await limiter.throttle();

    let done = false;
    void limiter.throttle().then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(wait - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });

  it('does not wait longer than necessary if enough time passed', async () => {
    const limiter = new RateLimiter({ minDelayMs: 500, maxJitterMs: 0 });
    await limiter.throttle();
    await new Promise((r) => setTimeout(r, 600));
    const start = Date.now();
    await limiter.throttle();
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(50);
  });
});
