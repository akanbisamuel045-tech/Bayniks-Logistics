// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { installCustomerAuthRefresh, saveStoredAuth, getStoredAuth } from '../lib/runtime';

describe('Customer Web automatic access token refresh on 401', () => {
  const originalFetch = window.fetch;

  beforeEach(() => {
    localStorage.clear();
    saveStoredAuth('expired-cust-token', { id: 'u1', role: 'admin' }, 'valid-cust-refresh');
  });

  afterEach(() => {
    window.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('exchanges refresh token once on 401 and retries original request with fresh access token', async () => {
    const calls: Array<{ url: string; auth: string | null }> = [];
    window.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const auth = new Headers(init?.headers).get('Authorization');
      calls.push({ url, auth });

      if (url.includes('/api/v1/auth/refresh')) {
        return new Response(
          JSON.stringify({
            accessToken: 'fresh-cust-token',
            refreshToken: 'fresh-cust-refresh',
          }),
          { status: 200 }
        );
      }

      if (auth === 'Bearer expired-cust-token') {
        return new Response(JSON.stringify({ error: 'Invalid or expired access token' }), {
          status: 401,
        });
      }

      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    installCustomerAuthRefresh();

    const res = await window.fetch('/api/v1/admin/kyc/pending', {
      headers: { Authorization: 'Bearer expired-cust-token' },
    });

    expect(res.status).toBe(200);
    expect(getStoredAuth().token).toBe('fresh-cust-token');
    expect(localStorage.getItem('bayniks_refresh_token')).toBe('fresh-cust-refresh');
    expect(calls.filter((c) => c.url.includes('/api/v1/auth/refresh')).length).toBe(1);
    expect(calls[calls.length - 1]!.auth).toBe('Bearer fresh-cust-token');
  });
});

