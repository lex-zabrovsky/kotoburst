import { describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from '../src/app/pwa';

describe('registerServiceWorker', () => {
  it('registers the worker at the given URL', async () => {
    const register = vi.fn(async () => ({}));
    expect(await registerServiceWorker({ serviceWorker: { register } }, '/sw.js')).toBe(true);
    expect(register).toHaveBeenCalledWith('/sw.js');
  });

  it('does nothing in a browser without service workers', async () => {
    expect(await registerServiceWorker({}, '/sw.js')).toBe(false);
  });

  it('swallows a refusal (private mode, blocked, bad script)', async () => {
    const register = vi.fn(async () => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(await registerServiceWorker({ serviceWorker: { register } }, '/sw.js')).toBe(false);
  });

  it('swallows a register that throws at once', async () => {
    const register = vi.fn(() => {
      throw new Error('boom');
    });
    expect(await registerServiceWorker({ serviceWorker: { register } }, '/sw.js')).toBe(false);
  });
});
