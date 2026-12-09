import { describe, expect, it, vi } from 'vitest';
import worker from './index';
import type { Env } from './types';

describe('demo session access', () => {
  it('ignores demo cookies when demo mode is disabled', async () => {
    const prepare = vi.fn();
    const env = { DEMO_ENABLED: 'false', DB: { prepare } } as unknown as Env;
    const request = new Request('https://example.com/api/auth/session', {
      headers: {
        cookie: `pp_session=${crypto.randomUUID()}; pp_demo_auth=1`,
      },
    });

    const response = await worker.fetch(request, env);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ authenticated: false });
    expect(prepare).not.toHaveBeenCalled();
  });
});
