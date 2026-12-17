// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useRiderStore } from '../store/riderStore';
import { installRiderAuthRefresh } from '../services/authRefresh.service';

describe('Rider session auto-refresh on expired access token', () => {
  const originalFetch = window.fetch;

  afterEach(() => {
    window.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    useRiderStore.setState({
      isLoggedIn: true,
      simulationMode: false,
      authToken: 'expired-access',
      refreshToken: 'valid-refresh',
    });
  });

  it('refreshes once on 401 and retries the original request with the new token', async () => {
    const calls: Array<{ url: string; auth: string | null }> = [];
    window.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const auth = new Headers(init?.headers).get('Authorization');
      calls.push({ url, auth });
      if (url.includes('/api/v1/auth/refresh')) {
        return new Response(JSON.stringify({ accessToken: 'fresh-access', refreshToken: 'fresh-refresh' }), {
          status: 200,
        });
      }
      if (auth === 'Bearer expired-access') {
        return new Response(JSON.stringify({ error: 'Invalid or expired access token' }), { status: 401 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 201 });
    }) as unknown as typeof fetch;

    installRiderAuthRefresh();

    const res = await window.fetch('http://localhost:4000/api/v1/riders/onboard', {
      method: 'POST',
      headers: { Authorization: 'Bearer expired-access' },
    });

    expect(res.status).toBe(201);
    expect(useRiderStore.getState().authToken).toBe('fresh-access');
    expect(useRiderStore.getState().refreshToken).toBe('fresh-refresh');
    expect(calls.filter((c) => c.url.includes('/auth/refresh')).length).toBe(1);
    expect(calls[calls.length - 1]!.auth).toBe('Bearer fresh-access');
  });
});

